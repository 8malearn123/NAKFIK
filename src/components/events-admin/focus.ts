/** يضع المؤشر على أول حقل فيه خطأ داخل الحاوية، فيراه المنظم دون أن يبحث عنه */
export const focusFirstInvalid = (root: ParentNode | null) => {
  // بعد أن تُرسم رسائل الخطأ
  requestAnimationFrame(() => {
    const field = root?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!field) return;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center", behavior: "smooth" });
  });
};
