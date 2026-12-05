let converterPromise;

export async function japaneseToRomaji(text) {
  if (!text.trim()) return '';
  if (!converterPromise) {
    converterPromise = Promise.all([
      import('kuroshiro'),
      import('kuroshiro-analyzer-kuromoji'),
    ]).then(async ([kuroshiroModule, analyzerModule]) => {
      const Kuroshiro = kuroshiroModule.default;
      const KuromojiAnalyzer = analyzerModule.default;
      const converter = new Kuroshiro();
      await converter.init(new KuromojiAnalyzer({
        dictPath: `${import.meta.env.BASE_URL}kuromoji-dict/`,
      }));
      return converter;
    }).catch((error) => {
      converterPromise = null;
      throw error;
    });
  }
  const converter = await converterPromise;
  return converter.convert(text, { to: 'romaji', mode: 'spaced' });
}
