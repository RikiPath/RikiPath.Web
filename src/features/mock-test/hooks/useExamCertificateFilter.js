import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useLearnerProfile } from '@/features/dashboard/hooks/useLearnerHome.js';
import {
  certificateKeys,
  useCertificateLevelsQuery,
  useCertificateTypesQuery,
} from '@/features/learning-path/hooks/useCertificates.js';
import { getLevelsByCertificate } from '@/features/learning-path/api/certificateApi.js';

function normalizeCode(value) {
  return String(value || '').trim().toUpperCase();
}

/**
 * Dynamic certificate & level selector backed 100% by DB APIs (`/certificate-types`, `/CertificateLevel/by-certificate/{id}`)
 * and the learner's profile goal (`targetCertificateTypeId`, `targetJlptLevelId`).
 * Defaults to the learner's selected certificate so practice sets & mock exams are tailored automatically.
 */
export function useExamCertificateFilter({
  certParam = null,
  levelParam = 'ALL',
  enabled = true,
} = {}) {
  const profileQuery = useLearnerProfile({ enabled });
  const profile = profileQuery.data || null;

  const certTypesQuery = useCertificateTypesQuery();
  const certificateTypes = useMemo(() => certTypesQuery.data || [], [certTypesQuery.data]);

  const learnerCert = useMemo(() => {
    if (!certificateTypes.length || !profile) return null;
    if (profile.targetCertificateTypeId) {
      const byId = certificateTypes.find((c) => c.id === profile.targetCertificateTypeId);
      if (byId) return byId;
    }
    const targetCertName = normalizeCode(
      profile.targetCertificateTypeName || profile.setupState?.certificateTypeCode,
    );
    if (targetCertName) {
      const byName = certificateTypes.find((c) => normalizeCode(c.name) === targetCertName);
      if (byName) return byName;
    }
    return null;
  }, [certificateTypes, profile]);

  const activeCert = useMemo(() => {
    if (!certificateTypes.length) return null;
    const raw = String(certParam || '').trim();
    if (normalizeCode(raw) === 'ALL') return null;
    if (raw) {
      const matched = certificateTypes.find(
        (c) => normalizeCode(c.name) === normalizeCode(raw) || String(c.id) === raw,
      );
      if (matched) return matched;
    }
    // If URL explicitly requests a JLPT level (e.g. ?level=N5) without ?cert=, match JLPT automatically.
    const lvlUpper = normalizeCode(levelParam);
    if (lvlUpper && lvlUpper !== 'ALL') {
      if (/^N[1-5]$/.test(lvlUpper)) {
        const jlpt = certificateTypes.find((c) => normalizeCode(c.name) === 'JLPT');
        if (jlpt) return jlpt;
      }
      if (/KYU/i.test(lvlUpper)) {
        const kanken = certificateTypes.find((c) => normalizeCode(c.name) === 'KANKEN');
        if (kanken) return kanken;
      }
      if (/^LV\d/i.test(lvlUpper)) {
        const jsst = certificateTypes.find((c) => normalizeCode(c.name) === 'JSST');
        if (jsst) return jsst;
      }
    }
    return learnerCert;
  }, [certificateTypes, certParam, levelParam, learnerCert]);

  const activeCertKey = activeCert ? activeCert.name : 'ALL';
  const isJlptCert = normalizeCode(activeCert?.name) === 'JLPT';

  const levelsQuery = useCertificateLevelsQuery(enabled ? activeCert?.id : null);

  const levels = useMemo(() => {
    const raw = levelsQuery.data || [];
    const filtered = isJlptCert
      ? raw.filter((lvl) => !/^PRE[\s_-]*N5$/i.test(normalizeCode(lvl.code || lvl.name)))
      : raw;
    return [...filtered].sort((a, b) => (a.sortOrder ?? a.displayOrder ?? 99) - (b.sortOrder ?? b.displayOrder ?? 99));
  }, [levelsQuery.data, isJlptCert]);

  const activeLevelObj = useMemo(() => {
    const target = normalizeCode(levelParam);
    if (!target || target === 'ALL') return null;
    return levels.find((l) => normalizeCode(l.code || l.name) === target) || null;
  }, [levels, levelParam]);

  const otherCertNamesLower = useMemo(() => {
    if (!activeCert) return [];
    return certificateTypes
      .filter((c) => c.id !== activeCert.id)
      .map((c) => String(c.name || '').trim().toLowerCase())
      .filter((name) => name.length >= 3);
  }, [certificateTypes, activeCert]);

  const certLevelIdSet = useMemo(() => new Set(levels.map((l) => l.id)), [levels]);
  const certLevelCodeSet = useMemo(
    () => new Set(levels.map((l) => normalizeCode(l.code || l.name))),
    [levels],
  );

  const matchesCertificate = useMemo(() => {
    return (item) => {
      if (!activeCert) return true;
      const certLower = String(activeCert.name || '').trim().toLowerCase();
      const titleLower = String(item?.title || '').toLowerCase();
      const descLower = String(item?.description || '').toLowerCase();
      const itemLevelId = item?.jlptLevelId ?? item?.certificateLevelId ?? null;
      const itemLevelCode = normalizeCode(item?.jlptLevelName ?? item?.certificateLevelName);

      // Direct match via certificate's DB levels
      if ((itemLevelId && certLevelIdSet.has(itemLevelId)) || (itemLevelCode && certLevelCodeSet.has(itemLevelCode))) {
        // Keep explicitly-tagged Kanken/JSST exercises (even if stored under N5 level) out of JLPT tab
        if (isJlptCert && otherCertNamesLower.some((other) => titleLower.includes(other))) {
          return false;
        }
        return true;
      }

      // Cross-level fallback for non-JLPT certificates (e.g. Kanken exercise imported under N5)
      if (!isJlptCert && certLower && (titleLower.includes(certLower) || descLower.includes(certLower))) {
        return true;
      }

      return false;
    };
  }, [activeCert, certLevelIdSet, certLevelCodeSet, isJlptCert, otherCertNamesLower]);

  const sortRecommendedFirst = useMemo(() => {
    const targetLevelId = profile?.targetJlptLevelId ?? null;
    const targetLevelCode = normalizeCode(profile?.targetJlptLevelName);
    const learnerCertLower = String(learnerCert?.name || '').trim().toLowerCase();

    const scoreRelevance = (item) => {
      let score = 0;
      const itemLevelId = item?.jlptLevelId ?? item?.certificateLevelId ?? null;
      const itemLevelCode = normalizeCode(item?.jlptLevelName ?? item?.certificateLevelName);
      const titleLower = String(item?.title || '').toLowerCase();
      if (targetLevelId && itemLevelId === targetLevelId) score += 4;
      else if (targetLevelCode && itemLevelCode === targetLevelCode) score += 4;
      if (learnerCertLower && titleLower.includes(learnerCertLower)) score += 2;
      return score;
    };

    return (list) => {
      if (!targetLevelId && !targetLevelCode && !learnerCertLower) return list;
      return [...list].sort((a, b) => scoreRelevance(b) - scoreRelevance(a));
    };
  }, [profile?.targetJlptLevelId, profile?.targetJlptLevelName, learnerCert?.name]);

  const certificateOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Tất cả chứng chỉ' },
      ...certificateTypes.map((c) => ({
        value: c.name,
        label: learnerCert && c.id === learnerCert.id ? `${c.name} (Mục tiêu)` : c.name,
      })),
    ],
    [certificateTypes, learnerCert],
  );

  return {
    profile,
    certificateTypes,
    learnerCert,
    activeCert,
    activeCertKey,
    isJlptCert,
    levels,
    activeLevelObj,
    certificateOptions,
    matchesCertificate,
    sortRecommendedFirst,
    isLoadingMeta: certTypesQuery.isLoading || (Boolean(activeCert?.id) && levelsQuery.isLoading),
    metaError: certTypesQuery.error || levelsQuery.error || null,
    refetchMeta: () => {
      void certTypesQuery.refetch();
      if (activeCert?.id) void levelsQuery.refetch();
    },
  };
}

/**
 * Loads all active levels across every certificate from DB (for unified history filters like `/exam-result/`).
 */
export function useAllCertificateLevelsQuery(enabled = true) {
  const certTypesQuery = useCertificateTypesQuery();
  const certTypes = useMemo(() => certTypesQuery.data || [], [certTypesQuery.data]);

  const levelQueries = useQueries({
    queries: certTypes.map((cert) => ({
      queryKey: certificateKeys.levelsByCert(cert.id),
      queryFn: () => getLevelsByCertificate(cert.id),
      enabled: enabled && Boolean(cert.id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const allLevels = useMemo(() => {
    const seen = new Set();
    const out = [];
    certTypes.forEach((cert, idx) => {
      const rows = levelQueries[idx]?.data || [];
      rows.forEach((lvl) => {
        const code = String(lvl.code || lvl.name || '').trim();
        if (!code || /^PRE[\s_-]*N5$/i.test(code) || seen.has(code.toUpperCase())) return;
        seen.add(code.toUpperCase());
        out.push({
          ...lvl,
          code,
          certificateTypeName: cert.name,
        });
      });
    });
    return out;
  }, [certTypes, levelQueries]);

  return {
    levels: allLevels,
    isLoading: certTypesQuery.isLoading || levelQueries.some((q) => q.isLoading),
  };
}
