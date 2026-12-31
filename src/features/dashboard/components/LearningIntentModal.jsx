import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  GraduationCap,
  MessageCircle,
  Mic,
  PenLine,
  Sparkles,
  UsersRound,
} from 'lucide-react';
import { Badge, Button, Modal, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

export const LEARNING_INTENT_SESSION_KEY = 'rikipath:show-learning-intent';

const MAIN_CHOICES = [
  {
    id: 'jlpt',
    title: 'JLPT',
    subtitle: 'Ôn thi chứng chỉ JLPT N5–N2 theo lộ trình cá nhân hóa',
    badge: 'Đặt mục tiêu & đánh giá năng lực',
    tone: 'brand',
    Icon: GraduationCap,
  },
  {
    id: 'writing',
    title: 'Kanken (Hán tự & Luyện viết)',
    subtitle: 'Luyện Hán tự, viết tay theo chuẩn Kanken, viết câu/đoạn văn hoặc học cùng Giáo viên',
    badge: 'Chứng chỉ Kanken',
    tone: 'info',
    Icon: PenLine,
  },
  {
    id: 'speaking',
    title: 'JSST (Giao tiếp & Luyện nói)',
    subtitle: 'Luyện giao tiếp hằng ngày, công việc (nâng cao) chuẩn JSST hoặc học cùng Giáo viên',
    badge: 'Chứng chỉ JSST',
    tone: 'success',
    Icon: Mic,
  },
  {
    id: 'writing_speaking',
    title: 'Kanken + JSST',
    subtitle: 'Kết hợp toàn diện cả chứng chỉ Hán tự/Viết (Kanken) và Giao tiếp/Nói (JSST)',
    badge: 'Kết hợp 2 chứng chỉ',
    tone: 'warning',
    Icon: Sparkles,
  },
];

const SUB_FLOWS = {
  writing: {
    title: 'Bạn muốn ôn luyện Kanken (Hán tự & Viết) theo cách nào?',
    description: 'Chọn luyện tập với các dạng bài đã có sẵn trên hệ thống hoặc đăng ký lớp học Kanken trực tiếp cùng Giáo viên.',
    options: [
      {
        id: 'writing-lessons',
        title: 'Ôn với các dạng bài trên hệ thống',
        description: 'Học và luyện tập Hán tự, các dạng bài viết từ cơ bản đến nâng cao.',
        to: '/lessons?category=writing',
        badge: 'Tự ôn hệ thống',
        tone: 'info',
        Icon: BookOpen,
      },
      {
        id: 'writing-essay',
        title: 'Viết bài & chấm điểm cùng AI',
        description: 'Thực hành viết đoạn văn, bài luận và nhận nhận xét sửa lỗi chi tiết từ Riki AI.',
        to: '/riki/essay',
        badge: 'Luyện viết AI',
        tone: 'neutral',
        Icon: PenLine,
      },
      {
        id: 'writing-mentor',
        title: 'Học lớp Kanken cùng Giáo viên (Mentor)',
        description: 'Tham gia lớp nhóm chứng chỉ Kanken để được Giáo viên sửa chữ & bài viết trực tiếp.',
        to: '/cohorts?skillFocus=Kanken',
        badge: 'Lớp nhóm Kanken',
        tone: 'brand',
        Icon: UsersRound,
      },
    ],
  },
  speaking: {
    title: 'Bạn muốn ôn luyện JSST (Giao tiếp & Nói) theo hướng nào?',
    description: 'Chọn bối cảnh giao tiếp phù hợp hoặc tham gia lớp JSST luyện nói trực tiếp cùng Giáo viên.',
    options: [
      {
        id: 'speaking-daily',
        title: 'Ôn giao tiếp hằng ngày',
        description: 'Chào hỏi, mua sắm, hỏi đường, hẹn gặp, trò chuyện đời sống & sắc thái bạn bè/lịch sự.',
        to: '/lessons?category=speaking&track=daily',
        badge: 'Cơ bản · Đời sống',
        tone: 'info',
        Icon: MessageCircle,
      },
      {
        id: 'speaking-workplace',
        title: 'Ôn giao tiếp công việc (nâng cao)',
        description: 'Phỏng vấn, Horenso, kính ngữ với cấp trên & khách hàng, họp hành và đàm phán.',
        to: '/lessons?category=speaking&track=workplace',
        badge: 'Nâng cao · Công sở',
        tone: 'brand',
        Icon: Briefcase,
      },
      {
        id: 'speaking-mentor',
        title: 'Học lớp JSST cùng Giáo viên (Mentor)',
        description: 'Tham gia lớp nhóm chứng chỉ JSST để tương tác và chỉnh phát âm trực tiếp.',
        to: '/cohorts?skillFocus=JSST',
        badge: 'Lớp nhóm JSST',
        tone: 'success',
        Icon: UsersRound,
      },
    ],
  },
  writing_speaking: {
    title: 'Bạn muốn bắt đầu Kanken + JSST như thế nào?',
    description: 'Bạn có thể tự luyện từng chứng chỉ trên hệ thống hoặc tham gia lớp nhóm cùng Giáo viên.',
    options: [
      {
        id: 'ws-writing',
        title: 'Ôn Kanken (Hán tự & Viết) trên hệ thống',
        description: 'Luyện viết chữ, câu, đoạn văn và bài viết theo từng chủ đề.',
        to: '/lessons?category=writing',
        badge: 'Kanken · Hệ thống',
        tone: 'info',
        Icon: PenLine,
      },
      {
        id: 'ws-speaking-daily',
        title: 'Ôn JSST giao tiếp hằng ngày',
        description: 'Tình huống đời sống, chào hỏi, mua sắm, trò chuyện tự nhiên.',
        to: '/lessons?category=speaking&track=daily',
        badge: 'JSST · Hằng ngày',
        tone: 'success',
        Icon: MessageCircle,
      },
      {
        id: 'ws-speaking-workplace',
        title: 'Ôn JSST giao tiếp công việc (nâng cao)',
        description: 'Phỏng vấn, kính ngữ, Horenso và thuyết trình trong cuộc họp.',
        to: '/lessons?category=speaking&track=workplace',
        badge: 'JSST · Công việc',
        tone: 'warning',
        Icon: Briefcase,
      },
      {
        id: 'ws-mentor',
        title: 'Khám phá lớp Kanken & JSST cùng Giáo viên',
        description: 'Tham gia lớp nhóm Kanken hoặc JSST trực tiếp cùng Giáo viên để luyện thực chiến.',
        to: '/cohorts',
        badge: 'Lớp nhóm Mentor',
        tone: 'brand',
        Icon: UsersRound,
      },
    ],
  },
};

export default function LearningIntentModal({ open, onClose }) {
  const { tr } = useLocale();
  const navigate = useNavigate();
  const [selectedGoal, setSelectedGoal] = useState(null);

  const subFlow = selectedGoal ? SUB_FLOWS[selectedGoal] : null;

  function handleClose() {
    setSelectedGoal(null);
    onClose?.();
  }

  function handleMainSelect(choiceId) {
    if (choiceId === 'jlpt') {
      handleClose();
      navigate('/onboarding/');
      return;
    }
    setSelectedGoal(choiceId);
  }

  function handleNavigate(to) {
    handleClose();
    navigate(to);
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      size="lg"
      title={tr(subFlow ? subFlow.title : 'Bạn muốn ôn luyện gì?')}
      description={tr(
        subFlow
          ? subFlow.description
          : 'Chọn mục tiêu bạn quan tâm để RikiPath đưa bạn thẳng tới nội dung hoặc lớp học phù hợp.',
      )}
      footer={(
        <div className="flex w-full items-center justify-between gap-2">
          <div>
            {subFlow && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={ArrowLeft}
                onClick={() => setSelectedGoal(null)}
              >
                {tr('Quay lại')}
              </Button>
            )}
          </div>
          <Button type="button" variant="neutral" size="sm" onClick={handleClose}>
            {tr('Để sau')}
          </Button>
        </div>
      )}
    >
      {!subFlow ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {MAIN_CHOICES.map((choice) => {
            const Icon = choice.Icon;
            return (
              <button
                key={choice.id}
                type="button"
                onClick={() => handleMainSelect(choice.id)}
                className={cx(
                  'group rp-focus flex flex-col items-start gap-2.5 rounded-2xl border border-rp-line bg-white p-4 text-left transition-all',
                  'hover:border-rp-brand-border hover:bg-rp-brand-tint/30 hover:shadow-rp-sm',
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rp-brand-tint text-rp-brand-strong">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <Badge tone={choice.tone} size="sm" icon={false}>
                    {tr(choice.badge)}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <h3 className="m-0 text-base font-extrabold text-rp-navy">{tr(choice.title)}</h3>
                  <p className="m-0 text-xs leading-5 text-rp-text-2">{tr(choice.subtitle)}</p>
                </div>
                <span className="mt-auto inline-flex items-center gap-1 pt-1 text-xs font-semibold text-rp-brand-strong">
                  {tr('Chọn hướng này')}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {subFlow.options.map((opt) => {
            const Icon = opt.Icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleNavigate(opt.to)}
                className={cx(
                  'group rp-focus flex w-full items-start gap-3.5 rounded-2xl border border-rp-line bg-white p-4 text-left transition-all',
                  'hover:border-rp-brand-border hover:bg-rp-brand-tint/30 hover:shadow-rp-sm',
                )}
              >
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rp-bg-2 text-rp-brand-strong">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-sm font-extrabold text-rp-navy">{tr(opt.title)}</h3>
                    <Badge tone={opt.tone} size="sm" icon={false}>
                      {tr(opt.badge)}
                    </Badge>
                  </div>
                  <p className="m-0 text-xs leading-5 text-rp-text-2">{tr(opt.description)}</p>
                </div>
                <ArrowRight
                  className="mt-2 h-4 w-4 shrink-0 text-rp-brand-strong transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
