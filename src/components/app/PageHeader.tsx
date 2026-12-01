import { useEffect } from "react";

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  // سطر فوق العنوان: رابط رجوع أو مسار الصفحة
  eyebrow?: React.ReactNode;
}

const PageHeader = ({ title, description, actions, eyebrow }: PageHeaderProps) => {
  // عنوان تبويب المتصفح يتبع الصفحة، فلا يبقى عنوان الصفحة السابقة
  useEffect(() => {
    document.title = `${title} | نكفيك`;
  }, [title]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
        <h1 className="text-2xl font-bold leading-[34px]">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
};

export default PageHeader;
