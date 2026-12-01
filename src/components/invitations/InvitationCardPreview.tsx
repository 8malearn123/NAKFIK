import CustomTemplateRender from "@/components/design/CustomTemplateRender";
import { DEFAULT_OVERLAY } from "@/components/design/CustomTemplateDesigner";
import DesignPreview from "@/components/design/DesignPreview";
import type { Inv } from "@/lib/invitations";

type CardFields = Pick<
  Inv,
  | "title" | "host_name" | "custom_message" | "theme_color" | "accent_color" | "text_color" | "font_family" | "body_font"
  | "layout_style" | "ornament_style" | "background_image_url" | "cover_image_url" | "design_extras"
  | "use_custom_template" | "custom_template_url" | "name_overlay"
>;

interface InvitationCardPreviewProps {
  inv: Partial<CardFields>;
  guestName?: string;
  className?: string;
}

/** البطاقة كما يراها المدعو أعلى صفحة دعوته: قالب نكفيك أو التصميم المرفوع */
const InvitationCardPreview = ({ inv, guestName = "اسم المدعو", className }: InvitationCardPreviewProps) => {
  if (inv.use_custom_template && inv.custom_template_url) {
    return <CustomTemplateRender templateUrl={inv.custom_template_url} overlay={inv.name_overlay || DEFAULT_OVERLAY} guest={{ guest_name: guestName }} className={className} />;
  }
  return (
    <DesignPreview
      mode="invitation"
      design={{
        theme_color: inv.theme_color || "#492C5A",
        accent_color: inv.accent_color || "#CC8E3D",
        background_color: "#FFFFFF",
        text_color: inv.text_color || "#FFFFFF",
        heading_font: inv.font_family || "Cairo",
        body_font: inv.body_font || inv.font_family || "Cairo",
        layout_style: inv.layout_style || "classic",
        ornament_style: inv.ornament_style || "none",
        background_image_url: inv.background_image_url || inv.cover_image_url || null,
        ...((inv.design_extras as Record<string, unknown>) || {}),
      }}
      title={inv.title || "اسم المناسبة"}
      subtitle={inv.host_name ? `يتشرف بدعوتكم · ${inv.host_name}` : "دعوة كريمة"}
      body={inv.custom_message || undefined}
      guestName={guestName}
      className={className}
    />
  );
};

export default InvitationCardPreview;
