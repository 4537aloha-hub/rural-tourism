export function nullableInput(value: number | string | null): number | null {
  if (value === null || (typeof value === 'string' && value.trim() === '')) return null;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) throw new Error('请输入有效数字，或留空待核实');
  return number;
}
export function imageFormFields(cover: unknown, gallery: unknown) {
  return {
    cover: typeof cover === 'string' ? cover.trim() : '',
    gallery: Array.isArray(gallery)
      ? gallery
          .filter((value): value is string => typeof value === 'string' && !!value.trim())
          .map((value) => value.trim())
      : [],
  };
}
