/**
 * الوضع التجريبي (Demo mode)
 * --------------------------------------------------------------
 * يسمح بتجربة المنصة بحسابات الديمو حتى لو لم تكن قاعدة البيانات متاحة.
 * عند تسجيل الدخول بأحد حسابات الديمو نحاول أولاً الخادم الحقيقي؛ إن لم يكن
 * متاحاً (أو رفض الحساب) نفعّل الوضع التجريبي ونخدم جميع طلبات Supabase
 * (المصادقة، الجداول، التخزين، الدوال) من قاعدة بيانات وهمية داخل المتصفح.
 * تبقى البيانات في localStorage لهذا المتصفح فقط، ويُلغى الوضع عند تسجيل الخروج.
 */

export const DEMO_PASSWORD = "Demo@12345";
const MODE_KEY = "nakfeek-demo-mode";
const DB_KEY = "nakfeek-demo-db-v9";
const REAL_LOGIN_TIMEOUT_MS = 6000;

const ORG_ID = "00000000-0000-4000-a000-000000000001";        // منظم شامل (عام + خاص)
const ORG_PUBLIC_ID = "00000000-0000-4000-a000-000000000002"; // منظم فعاليات عامة
const ORG_PRIVATE_ID = "00000000-0000-4000-a000-000000000003"; // منظم فعاليات خاصة
export const DEMO_USERS = {
  "admin@nakfeek.sa": { id: "00000000-0000-4000-a000-0000000000a1", full_name: "مدير المنصة", account_type: "attendee" },
  "org1@nakfeek.sa": { id: "00000000-0000-4000-a000-0000000000b1", full_name: "منظم شامل تجريبي", account_type: "organizer" },
  "org-public@nakfeek.sa": { id: "00000000-0000-4000-a000-0000000000b2", full_name: "منظم الفعاليات العامة", account_type: "organizer" },
  "org-private@nakfeek.sa": { id: "00000000-0000-4000-a000-0000000000b3", full_name: "نوف العتيبي", account_type: "organizer" },
  "attendee1@nakfeek.sa": { id: "00000000-0000-4000-a000-0000000000c1", full_name: "حاضر تجريبي", account_type: "attendee" },
} as const;
type DemoEmail = keyof typeof DEMO_USERS;

type Row = Record<string, unknown>;
type DB = Record<string, Row[]>;

const safeStorage = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

export const isDemoMode = () => !!safeStorage.get(MODE_KEY);
const currentDemoEmail = (): DemoEmail | null => {
  const e = safeStorage.get(MODE_KEY);
  return e && e in DEMO_USERS ? (e as DemoEmail) : null;
};

/* ======================= البيانات الأولية ======================= */

const uuid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });

const daysFromNow = (d: number, hour = 19) => {
  const t = new Date();
  t.setDate(t.getDate() + d);
  t.setHours(hour, 0, 0, 0);
  return t.toISOString();
};

function seed(): DB {
  const now = new Date().toISOString();
  const admin = DEMO_USERS["admin@nakfeek.sa"];
  const org = DEMO_USERS["org1@nakfeek.sa"];
  const orgPub = DEMO_USERS["org-public@nakfeek.sa"];
  const orgPriv = DEMO_USERS["org-private@nakfeek.sa"];
  const att = DEMO_USERS["attendee1@nakfeek.sa"];

  const profiles = (Object.keys(DEMO_USERS) as DemoEmail[]).map((email) => ({
    id: DEMO_USERS[email].id, email, full_name: DEMO_USERS[email].full_name,
    account_type: DEMO_USERS[email].account_type, phone: "0500000000", org_name: null,
    avatar_url: null, bio: null, company: null, job_title: null, linkedin_url: null,
    x_handle: null, instagram_handle: null, profile_completed: true, created_at: now, updated_at: now,
  }));

  const event = (id: string, title: string, d: number, status: string, extra: Row = {}, orgId = ORG_ID, ownerId: string = org.id) => ({
    id, title_ar: title, title_en: null, description_ar: "فعالية تجريبية لعرض إمكانيات المنصة.", description_en: null,
    category: "conference", type: "public", status, organization_id: orgId, created_by: ownerId,
    start_date: daysFromNow(d), end_date: daysFromNow(d, 23), registration_deadline: null,
    venue_name: "مركز الملك عبدالعزيز الدولي", venue_address: "الرياض", venue_map_url: null,
    is_online: false, online_link: null, is_free: true, max_attendees: 300, current_attendees_count: 0,
    cover_image_url: null, private_link: null, invite_channels: ["whatsapp"], invite_message_template: null,
    invite_send_mode: "manual", referral_points: 20, share_points: 5, social_hashtags: null,
    social_share_enabled: false, social_share_text: null, rejection_reason: null, created_at: daysFromNow(-26), updated_at: daysFromNow(-3),
    ...extra,
  });
  const events = [
    event("00000000-0000-4000-b000-000000000001", "ملتقى الرياض للابتكار", 12, "published", { current_attendees_count: 25 }),
    event("00000000-0000-4000-b000-000000000002", "ورشة تصميم تجربة المستخدم", 25, "pending_review", { category: "workshop", max_attendees: 40, created_at: daysFromNow(-3) }),
    event("00000000-0000-4000-b000-000000000003", "لقاء رواد الأعمال", -20, "completed", { category: "meetup" }),
    event("00000000-0000-4000-b000-000000000011", "مهرجان جدة للتقنية", 9, "published", { current_attendees_count: 1, venue_name: "سوبر دوم جدة", venue_address: "جدة", max_attendees: 1500 }, ORG_PUBLIC_ID, orgPub.id),
    event("00000000-0000-4000-b000-000000000012", "مؤتمر التسويق الرقمي", 33, "published", { is_free: false, venue_name: "فندق الريتز كارلتون", max_attendees: 500 }, ORG_PUBLIC_ID, orgPub.id),
    event("00000000-0000-4000-b000-000000000013", "ندوة ريادة الأعمال النسائية", 45, "draft", { category: "seminar" }, ORG_PUBLIC_ID, orgPub.id),
  ];

  const inv = (id: string, title: string, d: number, extra: Row = {}, orgId = ORG_ID, ownerId: string = org.id) => ({
    id, title, organization_id: orgId, created_by: ownerId, event_date: daysFromNow(d, 20), status: "active",
    scope: "private", category: "wedding", formality: "formal", host_name: "عائلة الأحمد",
    venue_name: "قاعة الفيصلية", venue_address: "الرياض", venue_map_url: null, custom_message: "يسعدنا حضوركم ومشاركتنا فرحتنا",
    dress_code: null, theme_color: "#492C5A", accent_color: "#CC8E3D", text_color: "#FFFFFF", font_family: "Cairo",
    body_font: "Cairo", layout_style: "classic", ornament_style: "none", template_key: null, use_custom_template: false,
    custom_template_url: null, cover_image_url: null, background_image_url: null, name_overlay: {},
    allow_companions: true, max_companions: 2, max_attendees: null, contact_email: null, contact_phone: null,
    attachments: [], gift_options: {}, reminder_hours_before: null, design_extras: {},
    contact_whatsapp: null, gift_account_holder: null, gift_bank_name: null, gift_iban: null, gift_notes: null,
    created_at: daysFromNow(-180), updated_at: daysFromNow(-1), ...extra,
  });
  const invitations = [
    inv("00000000-0000-4000-c000-000000000001", "حفل زفاف خالد وسارة", 17),
    inv("00000000-0000-4000-c000-000000000002", "عشاء الشركاء السنوي", 5, { category: "corporate", formality: "business", host_name: "نكفيك التجارية", venue_name: "فندق الفيصلية" }),
    inv("00000000-0000-4000-c000-000000000003", "حفل تخرج دفعة 2026", 14, { category: "graduation", host_name: "عائلة القحطاني", venue_name: "قاعة الملكية" }),
    inv("00000000-0000-4000-c000-000000000004", "ملكة عبدالله وريم", 27, { status: "draft", host_name: "عائلة الشمري", venue_name: "دار المها", venue_address: "جدة" }),
    inv("00000000-0000-4000-c000-000000000005", "اجتماع مجلس الإدارة", 3, { category: "corporate", formality: "business", host_name: "شركة الأفق", venue_name: "برج المملكة" }),
    inv("00000000-0000-4000-c000-000000000006", "ملتقى خريجي الجامعة", -19, { category: "conference", formality: "business", host_name: "جامعة الملك سعود", venue_name: "مركز الملك عبدالعزيز" }),
    inv("00000000-0000-4000-c000-000000000011", "حفل تكريم المتفوقين", 9, { category: "graduation", host_name: "مدارس النخبة", venue_name: "قاعة الملكية" }, ORG_PRIVATE_ID, orgPriv.id),
    inv("00000000-0000-4000-c000-000000000012", "زفاف نوف وتركي", 6, { host_name: "عائلة العتيبي", venue_address: "جدة" }, ORG_PRIVATE_ID, orgPriv.id),
    inv("00000000-0000-4000-c000-000000000013", "لقاء أهالي الحي", 7, { category: "other", formality: "personal", host_name: "لجنة الحي", venue_name: "نادي الحي" }, ORG_PRIVATE_ID, orgPriv.id),
    // أُضيف مدعووها ولم تُرسل دعواتهم بعد
    inv("00000000-0000-4000-c000-000000000014", "ملكة ريم وفيصل", 24, { category: "engagement", formality: "personal", host_name: "عائلة الدوسري", venue_name: "دار المها", venue_address: "الرياض", theme_color: "#9B5C8F", accent_color: "#E8C5D0", font_family: "Amiri" }, ORG_PRIVATE_ID, orgPriv.id),
    // أُنشئت للتو: بلا مدعوين
    inv("00000000-0000-4000-c000-000000000015", "حفل تخرج نورة", 38, { category: "graduation", formality: "personal", host_name: "عائلة العتيبي", venue_name: null, venue_address: null, theme_color: "#1E3A5F", accent_color: "#C9A84C" }, ORG_PRIVATE_ID, orgPriv.id),
    // انتهت ولها سجل حضور
    inv("00000000-0000-4000-c000-000000000016", "عشاء العائلة السنوي", -12, { category: "other", formality: "personal", host_name: "عائلة العتيبي", venue_name: "استراحة النخيل", venue_address: "الرياض" }, ORG_PRIVATE_ID, orgPriv.id),
  ];
  // [مؤكد، معتذر، لم يرد، حضر فعلاً، أُرسلت الروابط]
  const plan: Record<string, [number, number, number, number, boolean]> = {
    "0001": [156, 18, 66, 0, true],
    "0002": [96, 9, 15, 0, true],
    "0003": [0, 0, 300, 0, false],
    "0005": [16, 1, 1, 0, true],
    "0006": [160, 5, 15, 142, true],
    "0011": [62, 4, 24, 0, true],
    "0012": [229, 21, 60, 0, true],
    "0013": [31, 4, 50, 0, true],
    "0014": [0, 0, 40, 0, false],
    "0016": [70, 6, 9, 61, true],
  };
  const firstNames = ["أحمد", "نورة", "فهد", "ريم", "سلمان", "هند", "ماجد", "لمى", "عبدالله", "سارة", "تركي", "منيرة", "خالد", "أسماء", "بدر", "جواهر", "محمد", "دانة", "عمر", "شهد"];
  const lastNames = ["العتيبي", "القحطاني", "الشمري", "الدوسري", "الحربي", "الزهراني", "المطيري", "السبيعي", "الغامدي", "العنزي", "السهلي", "البقمي", "الرشيدي", "الشهري", "المالكي", "العمري", "اليامي", "الخالدي"];
  const guests = invitations.flatMap((iv, k) => {
    const [c, d, n, attended, sent] = plan[iv.id.slice(-4)] ?? [0, 0, 0, 0, false];
    const total = c + d + n;
    return Array.from({ length: total }, (_, i) => {
      const status = i < c ? "confirmed" : i < c + d ? "declined" : "pending";
      // توزيع زمني مستقل عن ترتيب الحالات حتى لا تتركز الردود في الأشهر الأقدم
      const spread = ((i * 37) % Math.max(total, 1)) / Math.max(total, 1);
      const added = daysFromNow(-Math.round(178 - spread * 176), 12);
      const replied = status === "pending" ? null : daysFromNow(-Math.round(176 - spread * 174), 18);
      return {
        // كل اسم أول يمر على كل العائلات قبل أن يتكرر: 360 اسماً فريداً
        id: uuid(), invitation_id: iv.id, guest_name: `${firstNames[i % firstNames.length]} ${lastNames[(Math.floor(i / firstNames.length) + k) % lastNames.length]}`,
        guest_phone: `05${String(10000000 + k * 7000 + i * 13).slice(0, 8)}`, guest_email: null, guest_tier: i % 40 === 2 ? "vvip" : i % 12 === 0 ? "vip" : "regular",
        rsvp_status: status, companions_count: status === "confirmed" && i % 5 === 0 ? 1 + (i % 2) : 0, token: uuid(),
        invite_sent_at: sent ? added : null,
        // بعض من لم يردّوا فتحوا الدعوة فعلاً
        opened_at: sent && (status !== "pending" || i % 3 === 0) ? added : null,
        confirmed_at: replied,
        // الحضور يتوزع على الساعة الأولى من المناسبة
        checked_in_at: i < attended ? new Date(new Date(iv.event_date).getTime() + ((i * 7) % 75) * 60000).toISOString() : null,
        checked_out_at: null, notes: null, created_at: added, updated_at: added,
      };
    });
  });

  const guestList = (id: string, name: string, description: string, orgId = ORG_ID, ownerId: string = org.id) => ({
    id, organization_id: orgId, created_by: ownerId, name, description, created_at: now, updated_at: now,
  });
  const guestLists = [
    guestList("00000000-0000-4000-c100-000000000001", "ضيوف العائلة", "الأقارب والأصدقاء المقرّبون"),
    guestList("00000000-0000-4000-c100-000000000002", "كبار الشخصيات", "الرعاة والشركاء وضيوف الشرف"),
    guestList("00000000-0000-4000-c100-000000000011", "زملاء الدفعة", "خريجو دفعة 2026 وعائلاتهم", ORG_PRIVATE_ID, orgPriv.id),
  ];
  const contactNames = ["عبدالله الغامدي", "منيرة العنزي", "تركي السهلي", "أسماء البقمي", "بدر الرشيدي", "جواهر الشهري"];
  const guestListContacts = guestLists.flatMap((list, k) =>
    contactNames.map((n, i) => ({
      id: uuid(), list_id: list.id, guest_name: n, guest_phone: `0551${String(k * 10 + i).padStart(6, "0")}`,
      guest_email: null, notes: null, tags: null, created_at: now,
    })),
  );

  const ticketId = "00000000-0000-4000-d000-000000000001";
  const ticket = (id: string, eventId: string, name: string, extra: Row = {}) => ({
    id, event_id: eventId, name_ar: name, name_en: null, type: "free", price: 0, currency: "SAR",
    quantity_total: 300, quantity_sold: 0, is_active: true, is_for_sale: true, visibility: "public", description: null,
    allow_companions: false, max_companions: 0, attachments: [], badge_color: null, badge_logo_url: null, badge_symbol: null,
    badge_tier_label: null, sale_start: null, sale_end: null, created_at: now, ...extra,
  });
  const organization = (id: string, name: string, ownerId: string, email: string, planScope: string) => ({
    id, name, owner_id: ownerId, subscription_plan: "pro", plan_scope: planScope, is_active: true,
    description: "حساب منظم تجريبي", logo_url: "/favicon.svg", cover_image_url: null, brand_color: "#492C5A", phone: "0500000000",
    public_email: email, address: "الرياض", website: null, commercial_register: "1010000000", tax_number: "300000000000003",
    bank_name: "البنك التجريبي", iban: "SA0000000000000000000000", bank_account_holder: name, billing_name: null, billing_address: null, billing_tax_number: null,
    instagram_url: null, linkedin_url: null, snapchat_url: null, tiktok_url: null, twitter_url: null,
    privacy_policy: null, refund_policy: null, terms_text: null, subscription_expires_at: daysFromNow(300), created_at: now, updated_at: now,
  });
  const subscription = (accountId: string, used: number) => ({
    id: uuid(), account_id: accountId, account_type: "organizer", plan_id: PRO_PLAN_ID, status: "active",
    billing_cycle: "yearly", amount: 4990, currency: "SAR", events_quota: 50, events_used: used,
    current_period_start: now, current_period_end: daysFromNow(300), expires_at: daysFromNow(300),
    cancel_at_period_end: false, cancelled_at: null, created_at: now, updated_at: now,
  });
  const PRO_PLAN_ID = "00000000-0000-4000-e000-000000000002";
  const featuredId = (i: number) => `00000000-0000-4000-f100-00000000000${i + 1}`;
  const checkpointId = (n: number) => `00000000-0000-4000-d100-00000000000${n}`;

  // حضور ملتقى الرياض: أسماء وتذاكر حقيقية حتى تعمل شاشات الحضور والخريطة الحرارية
  const crowd = Array.from({ length: 24 }, (_, i) => ({
    ...profiles[0], id: uuid(), email: `guest${i + 1}@example.com`, account_type: "attendee", created_at: daysFromNow(-(i * 3) - 5),
    phone: `05${String(52000000 + i * 137)}`,
    full_name: `${firstNames[i % firstNames.length]} ${lastNames[i % lastNames.length]}`,
  }));
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60000).toISOString();
  const entryMinutes = (i: number) => 150 - i * 6;
  const crowdRegs = crowd.map((p, i) => ({
    id: uuid(), event_id: events[0].id, attendee_id: p.id, ticket_id: ticketId, status: i < 18 ? "checked_in" : "confirmed",
    payment_status: "free", amount_paid: 0, qr_code: `DEMO-QR-C${i + 1}`, registered_at: daysFromNow(-(i % 10) - 1), created_at: daysFromNow(-(i % 10) - 1),
    checked_in_at: i < 18 ? minutesAgo(entryMinutes(i)) : null,
  }));
  const scan = (reg: Row, checkpoint: number, scan_type: string, minutes: number) => ({
    id: uuid(), event_id: events[0].id, checkpoint_id: checkpointId(checkpoint), attendee_id: reg.attendee_id, registration_id: reg.id,
    scan_type, scanned_by: org.id, scanned_at: minutesAgo(minutes),
  });
  const scans = crowdRegs.slice(0, 18).flatMap((r, i) => [
    scan(r, i % 6 === 0 ? 2 : 1, "entry", entryMinutes(i)),
    ...(i % 3 ? [scan(r, 3, "entry", 120 - i * 5)] : []),
    ...(i % 5 === 0 ? [scan(r, 1, "exit", 40 - i)] : []),
  ]);

  return {
    profiles: [...profiles, ...crowd],
    user_roles: [
      { id: uuid(), user_id: admin.id, role: "super_admin" },
      { id: uuid(), user_id: org.id, role: "organizer" },
      { id: uuid(), user_id: orgPub.id, role: "organizer" },
      { id: uuid(), user_id: orgPriv.id, role: "organizer" },
    ],
    organizations: [
      organization(ORG_ID, "منظمة تجريبية شاملة", org.id, "org1@nakfeek.sa", "both"),
      organization(ORG_PUBLIC_ID, "شركة الفعاليات العامة", orgPub.id, "org-public@nakfeek.sa", "public"),
      organization(ORG_PRIVATE_ID, "عائلة العتيبي", orgPriv.id, "org-private@nakfeek.sa", "private"),
    ],
    events,
    tickets: [
      ticket(ticketId, events[0].id, "دخول عام", { quantity_sold: 25 }),
      ticket("00000000-0000-4000-d000-000000000011", "00000000-0000-4000-b000-000000000011", "دخول عام", { quantity_total: 1500, quantity_sold: 1 }),
      ticket("00000000-0000-4000-d000-000000000012", "00000000-0000-4000-b000-000000000012", "تذكرة VIP", { type: "vip", price: 350, quantity_total: 100 }),
    ],
    registrations: [
      { id: uuid(), event_id: events[0].id, attendee_id: att.id, ticket_id: ticketId, status: "confirmed", payment_status: "free", amount_paid: 0, qr_code: "DEMO-QR-1", registered_at: now, checked_in_at: null },
      { id: uuid(), event_id: events[2].id, attendee_id: att.id, ticket_id: null, status: "checked_in", payment_status: "free", amount_paid: 0, qr_code: "DEMO-QR-2", registered_at: now, checked_in_at: now },
      { id: uuid(), event_id: events[3].id, attendee_id: att.id, ticket_id: "00000000-0000-4000-d000-000000000011", status: "confirmed", payment_status: "free", amount_paid: 0, qr_code: "DEMO-QR-3", registered_at: now, checked_in_at: null },
      ...crowdRegs,
    ],
    account_subscriptions: [subscription(org.id, 3), { ...subscription(orgPub.id, 3), expires_at: daysFromNow(5), current_period_end: daysFromNow(5) }, subscription(orgPriv.id, 3)],
    private_invitations: invitations,
    private_invitation_guests: guests,
    team_members: [
      { id: uuid(), organization_id: ORG_ID, full_name: "نورة العمري", phone: "+966512345678", email: "noura@example.com", role: "event_manager", permissions: ["events.manage", "guests.manage", "reports.view"], invite_status: "accepted", joined_at: daysFromNow(-60), user_id: null, invited_by: org.id },
      { id: uuid(), organization_id: ORG_ID, full_name: "ماجد الحربي", phone: "+966534567890", email: "majed@example.com", role: "checkin_staff", permissions: ["checkin"], invite_status: "accepted", joined_at: daysFromNow(-30), user_id: null, invited_by: org.id },
      { id: uuid(), organization_id: ORG_ID, full_name: "لمى السبيعي", phone: "+966556789012", email: null, role: "reporter", permissions: ["reports.view"], invite_status: "pending", joined_at: null, user_id: null, invited_by: org.id },
    ],
    admin_team_members: [
      { id: uuid(), full_name: "سلمان الدوسري", email: "salman@example.com", phone: "+966501112222", permissions: ["users.manage", "events.review"], invite_status: "accepted", user_id: null, invited_by: admin.id, created_at: now, updated_at: now },
      { id: uuid(), full_name: "هند الزهراني", email: "hind@example.com", phone: null, permissions: ["finance.view"], invite_status: "pending", user_id: null, invited_by: admin.id, created_at: now, updated_at: now },
    ],
    in_app_notifications: [
      { user_id: org.id, title: "ردود جديدة على دعوتك", body: "أكد 12 مدعواً حضورهم اليوم في «حفل زفاف خالد وسارة».", link: "/dashboard/invitations/00000000-0000-4000-c000-000000000001", is_read: false, created_at: daysFromNow(0, 9) },
      { user_id: org.id, title: "مناسبة قريبة", body: "يبدأ «اجتماع مجلس الإدارة» بعد 3 أيام. جهّز تسجيل الحضور.", link: "/dashboard/invitations/00000000-0000-4000-c000-000000000005", is_read: false, created_at: daysFromNow(-1, 15) },
      { user_id: org.id, title: "تم تجديد اشتراكك", body: "تم تجديد الباقة الاحترافية لمدة سنة.", link: "/dashboard/subscription", is_read: true, created_at: daysFromNow(-6, 11) },
      { user_id: orgPriv.id, title: "ردود جديدة على دعوتك", body: "أكد 12 مدعواً حضورهم اليوم في «زفاف نوف وتركي».", link: "/dashboard/invitations/00000000-0000-4000-c000-000000000012", is_read: false, created_at: daysFromNow(0, 9) },
      { user_id: orgPriv.id, title: "مناسبة قريبة", body: "يبدأ «زفاف نوف وتركي» بعد 6 أيام، وبقي 60 مدعواً لم يردّوا.", link: "/dashboard/invitations/00000000-0000-4000-c000-000000000012?tab=guests", is_read: false, created_at: daysFromNow(-1, 15) },
      { user_id: orgPriv.id, title: "تم تجديد اشتراكك", body: "تم تجديد الباقة الاحترافية لمدة سنة.", link: "/dashboard/subscription", is_read: true, created_at: daysFromNow(-6, 11) },
      { user_id: att.id, title: "تم تأكيد تسجيلك", body: "تذكرتك لـ«ملتقى الرياض للابتكار» جاهزة. أبرز الرمز عند الدخول.", link: "/my-tickets", is_read: false, created_at: daysFromNow(0, 9) },
      { user_id: att.id, title: "تذكير بفعالية قريبة", body: "يبدأ «مهرجان جدة للتقنية» بعد 9 أيام.", link: "/my-tickets", is_read: true, created_at: daysFromNow(-2, 15) },
    ].map((n) => ({ id: uuid(), ...n })),
    announcements: [
      { id: uuid(), title: "تحديث جديد في تقارير الدعوات", content: "أضفنا تصدير التقارير بصيغة Excel وفلاتر التصنيف.", type: "info", status: "published", target_audience: "organizers", starts_at: daysFromNow(-4), expires_at: daysFromNow(10), created_by: admin.id, created_at: daysFromNow(-4), updated_at: now },
      { id: uuid(), title: "صيانة مجدولة ليلة الجمعة", content: "قد تتوقف بعض الخدمات لمدة 30 دقيقة بعد منتصف الليل.", type: "warning", status: "draft", target_audience: "all", starts_at: daysFromNow(6), expires_at: daysFromNow(7), created_by: admin.id, created_at: daysFromNow(-1), updated_at: now },
    ],
    service_provider_categories: [["تصوير", "Photography", "camera"], ["ضيافة", "Catering", "coffee"], ["تنسيق وديكور", "Decor", "flower"], ["صوت وإضاءة", "AV", "mic"]].map(([name_ar, name_en, icon], i) => ({ id: `00000000-0000-4000-f000-00000000000${i + 1}`, name_ar, name_en, icon, is_active: true, display_order: i, created_at: now, updated_at: now })),
    service_providers: [
      { id: uuid(), business_name: "عدسة الرياض", contact_name: "فيصل الغامدي", phone: "0501239876", email: "hello@lens.example", city: "الرياض", category_id: "00000000-0000-4000-f000-000000000001", description: "تصوير المناسبات والمؤتمرات", status: "pending", website_url: null, logo_url: null, created_at: daysFromNow(-2), updated_at: now },
      { id: uuid(), business_name: "ضيافة النخبة", contact_name: "عمر العنزي", phone: "0559871234", email: "orders@nokhba.example", city: "جدة", category_id: "00000000-0000-4000-f000-000000000002", description: "ضيافة فاخرة للمناسبات الخاصة", status: "approved", website_url: null, logo_url: null, created_at: daysFromNow(-20), updated_at: now },
    ],
    featured_services: [["تغطية تصويرية كاملة", "تصوير", "2,500", "يوم واحد"], ["تنسيق قاعة المناسبات", "تنسيق", "4,000", "يومان"], ["طاقم تسجيل الحضور", "تشغيل", "1,200", "يوم واحد"]].map(([name, category, price, duration], i) => ({ id: featuredId(i), name, category, description: "خدمة تقدمها نكفيك بفريق متخصص وتنفيذ كامل.", starting_price: Number(price.replace(",", "")), price_unit: "يبدأ من", duration, features: ["فريق متخصص", "تنفيذ كامل", "متابعة بعد المناسبة"], image_url: null, is_active: true, is_featured: i === 0, display_order: i, created_at: now, updated_at: now })),
    service_requests: [
      { id: uuid(), organizer_id: org.id, title: "تصوير حفل تخرج", description: "نحتاج مصورين اثنين لمدة أربع ساعات.", category_id: "00000000-0000-4000-f000-000000000001", city: "الرياض", budget: 3000, contact_phone: "0501234567", event_date: daysFromNow(14), status: "new", admin_notes: null, assigned_provider_id: null, created_at: daysFromNow(-1), updated_at: now },
      { id: uuid(), organizer_id: org.id, title: "ضيافة عشاء الشركاء", description: "ضيافة لنحو 120 ضيفاً.", category_id: "00000000-0000-4000-f000-000000000002", city: "الرياض", budget: 18000, contact_phone: null, event_date: daysFromNow(5), status: "in_review", admin_notes: null, assigned_provider_id: null, created_at: daysFromNow(-6), updated_at: now },
    ],
    service_bookings: [
      { id: uuid(), service_id: featuredId(0), customer_id: org.id, customer_name: "سارة الأحمد", customer_phone: "0501234567", customer_email: "org1@nakfeek.sa", city: "الرياض", event_date: daysFromNow(14), attendees_count: 300, notes: "حفل تخرج في قاعة الملكية", status: "new", admin_notes: null, created_at: daysFromNow(-2), updated_at: now },
      { id: uuid(), service_id: featuredId(2), customer_id: orgPriv.id, customer_name: "نوف العتيبي", customer_phone: "0559876543", customer_email: "org-private@nakfeek.sa", city: "جدة", event_date: daysFromNow(6), attendees_count: 310, notes: null, status: "confirmed", admin_notes: null, created_at: daysFromNow(-9), updated_at: now },
    ],
    checkpoints: [["البوابة الرئيسية", "entry", 20], ["بوابة كبار الضيوف", "entry", 6], ["القاعة الكبرى", "session", 16]].map(([name_ar, checkpoint_type, capacity], i) => ({ id: checkpointId(i + 1), event_id: events[0].id, name_ar, checkpoint_type, capacity, color: ["492C5A", "CC8E3D", "006962"][i], display_order: i, is_active: true, created_at: now, updated_at: now })),
    scan_events: scans,
    event_featured_cards: [["د. نورة العتيبي", "متحدثة رئيسية"], ["شركة الأفق", "الراعي الذهبي"], ["م. فهد الشمري", "ضيف شرف"]].map(([name, role_label], i) => ({ id: uuid(), event_id: events[0].id, name, role_label, description: "حضور مميز في ملتقى الرياض للابتكار.", image_url: null, display_order: i, is_active: true, created_at: now, updated_at: now })),
    partner_brands: [["فنادق الرتز", "ضيافة", 15], ["طيران ناس", "سفر", 10], ["ورد نجد", "تنسيق", 20]].map(([name, category, value], i) => ({ id: uuid(), name, category, description: "خصم حصري لمنظمي نكفيك.", discount_code: `NAKFEEK${value}`, discount_type: "percent", discount_value: value, terms: "يسري على الحجوزات الجديدة فقط.", website_url: null, logo_url: null, is_active: true, display_order: i, expires_at: daysFromNow(90), created_by: admin.id, created_at: now, updated_at: now })),
    transactions: [12, 9, 5, 0].map((d, i) => ({ id: uuid(), account_id: org.id, account_type: "organizer", amount: [3500, 1750, 5250, 700][i], commission_rate: 5, commission_amount: [175, 87.5, 262.5, 35][i], net_amount: [3325, 1662.5, 4987.5, 665][i], currency: "SAR", event_id: events[4].id, status: "completed", transaction_type: "ticket_sale", description_ar: "بيع تذاكر مؤتمر التسويق الرقمي", payment_method: "mada", created_at: daysFromNow(-d), updated_at: now })),
    payouts: [{ id: uuid(), account_id: org.id, account_type: "organizer", amount: 6650, currency: "SAR", status: "pending", bank_name: "البنك الأهلي", iban: "SA0000000000000000000000", account_holder_name: "مكتب الأحمد للمناسبات", transactions_count: 3, total_sales: 7000, total_commission: 350, created_at: daysFromNow(-3), updated_at: now }],
    commission_settings: [["ticket_sale", 5], ["reservation_deposit", 5], ["subscription", 0]].map(([category, rate_percent]) => ({ id: uuid(), category, rate_percent, is_active: true, min_amount: null, max_amount: null, created_at: now, updated_at: now })),
    networking_profiles: [
      { id: uuid(), user_id: att.id, connect_code: "demo-attendee-card", job_title: "مصممة منتجات", company: "استوديو نور", bio: "أحب بناء تجارب سهلة وواضحة.", whatsapp: "+966512345678", email_public: "attendee1@nakfeek.sa", expertise: ["تصميم", "بحث مستخدمين"], looking_for: ["شراكات", "فرص عمل"], networking_enabled: true, privacy_level: "public", created_at: now, updated_at: now },
      { id: uuid(), user_id: orgPub.id, connect_code: "demo-connection-card", job_title: "مدير فعاليات", company: "شركة الفعاليات العامة", bio: "تنظيم المؤتمرات الكبرى.", whatsapp: "+966598765432", email_public: "org-public@nakfeek.sa", expertise: ["إدارة فعاليات"], looking_for: [], networking_enabled: true, privacy_level: "public", created_at: now, updated_at: now },
    ],
    networking_connections: [{ id: uuid(), scanner_id: att.id, scanned_id: orgPub.id, event_id: events[0].id, scanned_at: daysFromNow(-8) }],
    guest_lists: guestLists,
    guest_list_contacts: guestListContacts,
    subscription_plans: [
      { id: uuid(), name_ar: "الأساسية", name_en: "Basic", target_type: "organizer", price: 0, price_monthly: 0, price_yearly: 0, price_per_event: 0, validity_months: 12, is_active: true, display_order: 1, features: [], max_events: 3, max_attendees_per_event: 100, max_total_attendees: null, max_reservations_per_month: null, whatsapp_quota: 100, badge_color: null, description_ar: null, description_en: null, created_at: now, updated_at: now },
      { id: PRO_PLAN_ID, name_ar: "الاحترافية", name_en: "Pro", target_type: "organizer", price: 499, price_monthly: 499, price_yearly: 4990, price_per_event: 0, validity_months: 12, is_active: true, display_order: 2, features: [], max_events: null, max_attendees_per_event: 1000, max_total_attendees: null, max_reservations_per_month: null, whatsapp_quota: 2000, badge_color: "#CC8E3D", description_ar: null, description_en: null, created_at: now, updated_at: now },
    ],
  };
}

let dbCache: DB | null = null;
const loadDB = (): DB => {
  if (dbCache) return dbCache;
  const raw = safeStorage.get(DB_KEY);
  try { dbCache = raw ? JSON.parse(raw) : null; } catch { dbCache = null; }
  // نحفظ البيانات الأولية فوراً حتى تبقى رموز الدعوات ثابتة بين الصفحات والتبويبات
  if (!dbCache) { dbCache = seed(); saveDB(); }
  return dbCache!;
};
const saveDB = () => dbCache && safeStorage.set(DB_KEY, JSON.stringify(dbCache));
const table = (name: string) => (loadDB()[name] ??= []);

/* ======================= المصادقة ======================= */

const b64url = (o: unknown) =>
  btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

const demoUser = (email: DemoEmail) => {
  const u = DEMO_USERS[email];
  return {
    id: u.id, aud: "authenticated", role: "authenticated", email, phone: "",
    email_confirmed_at: "2026-01-01T00:00:00Z", confirmed_at: "2026-01-01T00:00:00Z", last_sign_in_at: new Date().toISOString(),
    app_metadata: { provider: "email", providers: ["email"], demo: true },
    user_metadata: { full_name: u.full_name, account_type: u.account_type },
    identities: [], created_at: "2026-01-01T00:00:00Z", updated_at: new Date().toISOString(), is_anonymous: false,
  };
};

const demoSession = (email: DemoEmail) => {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7;
  const user = demoUser(email);
  const token = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: user.id, email, role: "authenticated", aud: "authenticated", exp, iat: exp - 604800, session_id: "demo" })}.demo`;
  return { access_token: token, token_type: "bearer", expires_in: 604800, expires_at: exp, refresh_token: `demo-${email}`, user };
};

/* ======================= محاكي PostgREST ======================= */

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? "" : JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json", ...headers },
  });

const parseValue = (v: string): unknown => {
  if (v === "null") return null;
  if (v === "true") return true;
  if (v === "false") return false;
  return v.replace(/^"(.*)"$/, "$1");
};

const cmp = (a: unknown, b: unknown) => {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  const na = Number(a), nb = Number(b);
  if (typeof a !== "boolean" && !isNaN(na) && !isNaN(nb) && String(a).trim() !== "" && String(b).trim() !== "") return na - nb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
};

const getPath = (row: Row, col: string): unknown => {
  // يدعم col->key و col->>key
  const m = col.split(/->>?/);
  let v: unknown = row[m[0]];
  for (const k of m.slice(1)) v = v && typeof v === "object" ? (v as Row)[k] : undefined;
  return v;
};

function matchCond(row: Row, col: string, expr: string): boolean {
  let negate = false;
  if (expr.startsWith("not.")) { negate = true; expr = expr.slice(4); }
  const dot = expr.indexOf(".");
  const op = expr.slice(0, dot);
  const raw = expr.slice(dot + 1);
  const v = getPath(row, col);
  let r: boolean;
  switch (op) {
    case "eq": r = cmp(v, parseValue(raw)) === 0 && v != null; break;
    case "neq": r = v == null || cmp(v, parseValue(raw)) !== 0; break;
    case "gt": r = v != null && cmp(v, raw) > 0; break;
    case "gte": r = v != null && cmp(v, raw) >= 0; break;
    case "lt": r = v != null && cmp(v, raw) < 0; break;
    case "lte": r = v != null && cmp(v, raw) <= 0; break;
    case "is": r = raw === "null" ? v == null : v === parseValue(raw); break;
    case "in": {
      const list = raw.replace(/^\(|\)$/g, "").split(",").map((x) => String(parseValue(x.trim())));
      r = v != null && list.includes(String(v)); break;
    }
    case "like": case "ilike": {
      const re = new RegExp("^" + raw.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/[*%]/g, ".*") + "$", op === "ilike" ? "i" : "");
      r = v != null && re.test(String(v)); break;
    }
    case "cs": {
      const want = raw.replace(/^[{[]|[}\]]$/g, "").split(",").map((x) => x.replace(/"/g, "").trim()).filter(Boolean);
      r = Array.isArray(v) && want.every((w) => (v as unknown[]).map(String).includes(w)); break;
    }
    case "ov": {
      const want = raw.replace(/^[{[]|[}\]]$/g, "").split(",").map((x) => x.replace(/"/g, "").trim());
      r = Array.isArray(v) && want.some((w) => (v as unknown[]).map(String).includes(w)); break;
    }
    default: r = true;
  }
  return negate ? !r : r;
}

// تقسيم "a.eq.1,and(b.eq.2,c.eq.3)" على مستوى الأقواس العليا
const splitTop = (s: string) => {
  const out: string[] = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
};

function matchLogic(row: Row, kind: "or" | "and", inner: string): boolean {
  const parts = splitTop(inner.replace(/^\(|\)$/g, ""));
  const res = parts.map((p) => {
    const m = p.match(/^(or|and)\((.*)\)$/);
    if (m) return matchLogic(row, m[1] as "or" | "and", m[2]);
    const i = p.indexOf(".");
    return matchCond(row, p.slice(0, i), p.slice(i + 1));
  });
  return kind === "or" ? res.some(Boolean) : res.every(Boolean);
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

// حذف الأب يحذف توابعه في قاعدة البيانات الحقيقية؛ بدون محاكاته تبقى أرقام اللوحات تعدّ مدعوي مناسبة محذوفة
const DELETE_CASCADE: Record<string, [string, string][]> = {
  private_invitations: [
    ["private_invitation_guests", "invitation_id"], ["invitation_days", "invitation_id"], ["invitation_gates", "invitation_id"],
    ["invitation_guest_scans", "invitation_id"], ["invitation_schedule_changes", "invitation_id"], ["invitation_reminders", "invitation_id"],
  ],
  guest_lists: [["guest_list_contacts", "list_id"]],
};

// قيم تضعها قاعدة البيانات الحقيقية تلقائياً عند الإدراج (DEFAULT)، فنحاكيها حتى
// يحصل المدعو المضاف يدوياً على رمز دعوة وحالة، مثل المدعو القادم من البيانات الأولية
const INSERT_DEFAULTS: Record<string, () => Row> = {
  private_invitation_guests: () => ({
    token: uuid(), rsvp_status: "pending", companions_count: 0, guest_tier: "regular", guest_email: null, guest_phone: null,
    invite_sent_at: null, opened_at: null, confirmed_at: null, checked_in_at: null, checked_out_at: null, notes: null,
  }),
  private_invitations: () => ({ status: "draft", scope: "private", allow_companions: false, max_companions: 0 }),
  guest_list_contacts: () => ({ guest_phone: null, guest_email: null, notes: null, tags: null }),
  networking_profiles: () => ({ connect_code: uuid().replace(/-/g, "").slice(0, 12), networking_enabled: true }),
  event_guests: () => ({
    rsvp_token: uuid(), rsvp_status: "not_sent", guest_email: null, ticket_id: null, extra_data: {}, parent_guest_id: null,
    companions_allowed: 0, companions_used: 0, invite_sent_at: null, invite_sent_channels: [], invite_send_status: "pending",
    whatsapp_opened_at: null, confirmed_at: null, import_batch_id: null,
  }),
};

function filterRows(rows: Row[], params: URLSearchParams): Row[] {
  return rows.filter((row) => {
    for (const [k, v] of params.entries()) {
      if (RESERVED.has(k)) continue;
      if (k === "or" || k === "and") { if (!matchLogic(row, k, v)) return false; continue; }
      if (k.endsWith(".or") || k.endsWith(".and")) continue; // فلاتر على الجداول المضمّنة — تُتجاهل
      if (k.includes(".")) continue;
      if (!matchCond(row, k, v)) return false;
    }
    return true;
  });
}

/* --- تضمين الجداول المرتبطة: organization:organizations(id,name) --- */

const singular = (t: string) => t.replace(/ies$/, "y").replace(/s$/, "");

// جداول لا يتبع عمود ربطها بالأب نمط <الأب>_id
const CHILD_FK: Record<string, string> = { guest_list_contacts: "list_id", private_invitation_guests: "invitation_id" };
// وجداول يشير إليها عمود لا يطابق اسمها
const PARENT_FK: Record<string, string> = { featured_services: "service_id" };
// التضمين باسم عمود الربط (events:event_id(...)): جدول العمود حين لا يكون جمع اسمه
const FK_COLUMN_TABLE: Record<string, string> = { invitation_id: "private_invitations", list_id: "guest_lists", service_id: "featured_services" };
const plural = (t: string) => (t.endsWith("y") ? `${t.slice(0, -1)}ies` : `${t}s`);

function parseSelect(sel: string) {
  const items = splitTop(sel.replace(/\s+/g, ""));
  return items.map((it) => {
    const m = it.match(/^(?:([\w]+):)?([\w]+)(?:![\w]+)*\((.*)\)$/);
    if (!m) return null;
    return { alias: m[1] || m[2], table: m[2], inner: m[3] };
  }).filter(Boolean) as { alias: string; table: string; inner: string }[];
}

function embed(rows: Row[], parentTable: string, sel: string | null): Row[] {
  if (!sel) return rows;
  const rels = parseSelect(sel);
  if (!rels.length) return rows.map((r) => ({ ...r }));
  const db = loadDB();
  return rows.map((row) => {
    const out: Row = { ...row };
    for (const rel of rels) {
      // صيغة PostgREST الثانية: alias:fk_column(...) كما في events:event_id(title_ar, …)
      if (!db[rel.table] && rel.table.endsWith("_id") && row[rel.table] !== undefined) {
        const parent = FK_COLUMN_TABLE[rel.table] ?? plural(rel.table.slice(0, -3));
        const found = (db[parent] ?? []).find((t) => t.id === row[rel.table]) ?? null;
        out[rel.alias] = found ? embed([found], parent, rel.inner)[0] : null;
        continue;
      }
      const target = db[rel.table] ?? [];
      const fk = PARENT_FK[rel.table] ?? `${singular(rel.table)}_id`;
      const aliasFk = `${rel.alias}_id`;
      if (row[aliasFk] !== undefined || row[fk] !== undefined) {
        const id = row[aliasFk] ?? row[fk];
        const found = target.find((t) => t.id === id) ?? null;
        out[rel.alias] = found ? embed([found], rel.table, rel.inner)[0] : null;
      } else {
        const back = CHILD_FK[rel.table] ?? `${singular(parentTable)}_id`;
        const kids = target.filter((t) => t[back] === row.id);
        // PostgREST يعيد table(count) صفاً واحداً فيه العدد
        out[rel.alias] = rel.inner === "count" ? [{ count: kids.length }] : embed(kids, rel.table, rel.inner);
      }
    }
    return out;
  });
}

function handleRest(method: string, url: URL, headers: Headers, body: string | null): Response {
  const path = url.pathname.replace(/^.*\/rest\/v1\//, "");
  if (path.startsWith("rpc/")) return handleRpc(path.slice(4), body);

  const name = path.split("/")[0];
  const rows = table(name);
  // RLS في الخادم تقصر الإشعارات على صاحبها، والإدراج يبقى مسموحاً لغيره
  const demoEmail = currentDemoEmail();
  const visible = name === "in_app_notifications" ? rows.filter((r) => demoEmail !== null && r.user_id === DEMO_USERS[demoEmail].id) : rows;
  const params = url.searchParams;
  const prefer = headers.get("Prefer") ?? "";
  const wantsObject = (headers.get("Accept") ?? "").includes("vnd.pgrst.object");
  const returnRep = prefer.includes("return=representation");

  const respond = (data: Row[], total = data.length) => {
    const range = `0-${Math.max(0, data.length - 1)}/${total}`;
    if (method === "HEAD") return new Response(null, { status: 200, headers: { "Content-Range": range } });
    if (wantsObject) {
      if (data.length !== 1) return json({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `The result contains ${data.length} rows`, hint: null }, 406);
      return json(data[0], 200, { "Content-Range": range });
    }
    return json(data, 200, { "Content-Range": range });
  };

  if (method === "GET" || method === "HEAD") {
    let res = filterRows(visible, params);
    const order = params.get("order");
    if (order) {
      const keys = order.split(",").map((o) => { const [c, dir, nulls] = o.split("."); return { c, desc: dir === "desc", nulls }; });
      res = [...res].sort((a, b) => {
        for (const k of keys) { const d = cmp(a[k.c], b[k.c]); if (d) return k.desc ? -d : d; }
        return 0;
      });
    }
    const total = res.length;
    let from = Number(params.get("offset") ?? 0);
    let to = params.get("limit") ? from + Number(params.get("limit")) - 1 : Infinity;
    const rangeH = headers.get("Range");
    if (rangeH) { const [a, b] = rangeH.split("-").map(Number); from = a; to = b; }
    res = res.slice(from, to === Infinity ? undefined : to + 1);
    return respond(embed(res, name, params.get("select")), total);
  }

  const now = new Date().toISOString();
  if (method === "POST") {
    const input = body ? JSON.parse(body) : [];
    const list: Row[] = Array.isArray(input) ? input : [input];
    const upsert = prefer.includes("resolution=merge-duplicates") || prefer.includes("resolution=ignore-duplicates");
    const conflict = (params.get("on_conflict") ?? "id").split(",");
    const written: Row[] = [];
    for (const item of list) {
      const existing = upsert ? rows.find((r) => conflict.every((c) => item[c] !== undefined && r[c] === item[c])) : undefined;
      if (existing) {
        if (!prefer.includes("ignore-duplicates")) Object.assign(existing, item, { updated_at: now });
        written.push(existing);
      } else {
        const row: Row = { id: uuid(), created_at: now, updated_at: now, ...(INSERT_DEFAULTS[name]?.() ?? {}), ...item };
        rows.push(row);
        written.push(row);
      }
    }
    saveDB();
    return returnRep ? respond(embed(written, name, params.get("select"))) : new Response(null, { status: 201 });
  }
  if (method === "PATCH") {
    const patch = body ? JSON.parse(body) : {};
    const hits = filterRows(visible, params);
    hits.forEach((r) => Object.assign(r, patch, { updated_at: now }));
    saveDB();
    return returnRep ? respond(embed(hits, name, params.get("select"))) : new Response(null, { status: 204 });
  }
  if (method === "DELETE") {
    const hits = filterRows(visible, params);
    const db = loadDB();
    db[name] = rows.filter((r) => !hits.includes(r));
    const gone = new Set(hits.map((r) => r.id));
    for (const [child, fk] of DELETE_CASCADE[name] ?? []) {
      if (db[child]) db[child] = db[child].filter((r) => !gone.has(r[fk]));
    }
    saveDB();
    return returnRep ? respond(hits) : new Response(null, { status: 204 });
  }
  return json({ message: "Unsupported in demo mode" }, 405);
}

function handleRpc(fn: string, body: string | null): Response {
  const args = body ? JSON.parse(body) : {};
  const db = loadDB();
  switch (fn) {
    case "has_role":
      return json(db.user_roles.some((r) => r.user_id === args._user_id && r.role === args._role));
    case "find_user_id_by_email":
      return json(db.profiles.find((p) => String(p.email).toLowerCase() === String(args.p_email ?? args._email ?? args.email ?? "").toLowerCase())?.id ?? null);
    case "get_invitation_by_token": {
      const g = db.private_invitation_guests.find((x) => x.token === (args._token ?? args.token));
      if (!g) return json(null);
      return json({ ...g, guest: g, invitation: db.private_invitations.find((i) => i.id === g.invitation_id) ?? null });
    }
    case "confirm_invitation_rsvp": {
      const g = db.private_invitation_guests.find((x) => x.token === args._token);
      if (!g) return json({ message: "GUEST_NOT_FOUND" }, 400);
      const inv = db.private_invitations.find((i) => i.id === g.invitation_id);
      const companions = args._status === "confirmed" && inv?.allow_companions
        ? Math.max(0, Math.min(Number(args._companions) || 0, Number(inv.max_companions) || 0))
        : 0;
      const now = new Date().toISOString();
      Object.assign(g, { rsvp_status: args._status, companions_count: companions, confirmed_at: now, updated_at: now });
      saveDB();
      return json({ ok: true, rsvp_status: args._status, companions_count: companions });
    }
    case "import_list_to_invitation": {
      const guests = db.private_invitation_guests;
      const isDuplicate = (c: Row) => guests.some((g) => g.invitation_id === args._invitation_id && (
        (g.guest_phone != null && g.guest_phone === c.guest_phone) ||
        (g.guest_email != null && g.guest_email === c.guest_email) ||
        (g.guest_name === c.guest_name && c.guest_phone == null && c.guest_email == null)
      ));
      const fresh = db.guest_list_contacts.filter((c) => c.list_id === args._list_id && !isDuplicate(c));
      const now = new Date().toISOString();
      guests.push(...fresh.map((c) => ({
        id: uuid(), invitation_id: args._invitation_id, guest_name: c.guest_name, guest_phone: c.guest_phone,
        guest_email: c.guest_email, rsvp_status: "pending", companions_count: 0, token: uuid(),
        invite_sent_at: null, confirmed_at: null, checked_in_at: null, notes: null, created_at: now, updated_at: now,
      })));
      saveDB();
      return json(fresh.length);
    }
    case "mark_invitation_opened": {
      const g = db.private_invitation_guests.find((x) => x.token === args._token);
      if (g && !g.opened_at) { g.opened_at = new Date().toISOString(); saveDB(); }
      return json(null);
    }
    case "get_connect_card": {
      const card = (db.networking_profiles ?? []).find((n) => n.connect_code === args._code && n.networking_enabled !== false);
      if (!card) return json([]);
      const p = db.profiles.find((x) => x.id === card.user_id) ?? {};
      return json([{
        ...card, full_name: p.full_name ?? null, avatar_url: p.avatar_url ?? null,
        job_title: card.job_title ?? p.job_title ?? null, company: card.company ?? p.company ?? null, bio: card.bio ?? p.bio ?? null,
        whatsapp: card.whatsapp ?? p.phone ?? null, email_public: card.email_public ?? p.email ?? null,
      }]);
    }
    case "cancel_event":
    case "reschedule_event": {
      const ev = db.events.find((e) => e.id === args.p_event_id);
      if (!ev) return json({ message: "EVENT_NOT_FOUND" }, 400);
      const now = new Date().toISOString();
      const registrants = db.registrations.filter((r) => r.event_id === ev.id && r.status !== "cancelled");
      const reason = String(args.p_reason ?? "").trim();
      const old = ev.start_date;
      if (fn === "cancel_event") {
        Object.assign(ev, { status: "cancelled", updated_at: now });
      } else {
        if (!args.p_new_start) return json({ message: "NEW_DATE_REQUIRED" }, 400);
        const shift = new Date(String(args.p_new_start)).getTime() - new Date(String(old)).getTime();
        Object.assign(ev, {
          start_date: args.p_new_start,
          end_date: ev.end_date ? new Date(new Date(String(ev.end_date)).getTime() + shift).toISOString() : ev.end_date,
          status: ev.status === "cancelled" ? "published" : ev.status,
          updated_at: now,
        });
      }
      const title = fn === "cancel_event" ? "تم إلغاء الفعالية" : "تغيّر موعد الفعالية";
      const body = fn === "cancel_event"
        ? `نعتذر، أُلغيت «${ev.title_ar}»${reason ? `. السبب: ${reason}` : ""}.`
        : `تغيّر موعد «${ev.title_ar}»${reason ? `. السبب: ${reason}` : ""}. راجع تذكرتك لمعرفة الموعد الجديد.`;
      (db.in_app_notifications ??= []).push(...registrants.map((r) => ({ id: uuid(), user_id: r.attendee_id, title, body, link: "/my-tickets", is_read: false, created_at: now })));
      (db.event_schedule_changes ??= []).push({
        id: uuid(), event_id: ev.id, action: fn === "cancel_event" ? "cancelled" : "rescheduled", reason: reason || null,
        old_start_date: old, new_start_date: fn === "cancel_event" ? null : args.p_new_start, notified_count: registrants.length, created_at: now,
      });
      saveDB();
      return json(registrants.length);
    }
    default:
      return json(null);
  }
}

/* --- دوال الحافة: ما تعتمد الواجهة على نتيجته يُحاكى، والباقي يرد بنجاح عام --- */

function handleFunction(name: string, body: string | null): Response {
  let args: Row = {};
  try { args = body ? JSON.parse(body) : {}; } catch { /* جسم غير JSON */ }
  if (name === "confirm-rsvp") {
    // يطابق supabase/functions/confirm-rsvp: تأكيد مدعو الفعالية برمزه وإشعار المنظّم
    const db = loadDB();
    const guest = (db.event_guests ?? []).find((g) => g.rsvp_token === args.token);
    if (!guest) return json({ error: "invalid_token" }, 404);
    const event = (db.events ?? []).find((e) => e.id === guest.event_id) ?? null;
    if (event?.status === "cancelled") return json({ error: "event_cancelled", guest, event }, 400);
    if (event && new Date(String(event.start_date)) < new Date()) return json({ error: "event_passed", guest, event }, 400);
    if (guest.rsvp_status === "confirmed") return json({ status: "already_confirmed", guest, event });
    const now = new Date().toISOString();
    Object.assign(guest, { rsvp_status: "confirmed", confirmed_at: now, updated_at: now });
    const ownerId = (db.organizations ?? []).find((o) => o.id === event?.organization_id)?.owner_id;
    if (ownerId) {
      (db.in_app_notifications ??= []).push({
        id: uuid(), user_id: ownerId, title: "تأكيد حضور جديد", body: `${guest.guest_name} أكد حضوره للفعالية`,
        link: "/dashboard/events", is_read: false, created_at: now,
      });
    }
    saveDB();
    return json({ status: "confirmed", guest, event });
  }
  return json({ success: true, demo: true });
}

/* ======================= نقطة الدخول ======================= */

const urlOf = (input: RequestInfo | URL) =>
  new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

async function readBody(input: RequestInfo | URL, init?: RequestInit): Promise<string | null> {
  if (init?.body != null) return typeof init.body === "string" ? init.body : null;
  if (input instanceof Request) { try { return await input.clone().text(); } catch { return null; } }
  return null;
}

function handleDemo(method: string, url: URL, headers: Headers, body: string | null): Response {
  const p = url.pathname;
  const email = currentDemoEmail();

  if (p.includes("/auth/v1/")) {
    if (p.endsWith("/logout")) { disableDemoMode(); return new Response(null, { status: 204 }); }
    if (!email) return json({ code: 401, error_code: "session_not_found", msg: "Session not found" }, 401);
    if (p.endsWith("/token")) return json(demoSession(email));
    if (p.endsWith("/user")) return json(demoUser(email));
    if (p.endsWith("/signup") || p.endsWith("/recover"))
      return json({ code: 400, error_code: "demo_mode", msg: "غير متاح في الوضع التجريبي" }, 400);
    return json({});
  }
  if (p.includes("/rest/v1/")) return handleRest(method, url, headers, body);
  if (p.includes("/storage/v1/")) {
    if (method === "GET") return json([]);
    return json({ Key: p.replace(/^.*\/object\//, ""), Id: uuid() });
  }
  if (p.includes("/functions/v1/")) return handleFunction(p.replace(/^.*\/functions\/v1\//, "").replace(/\/$/, ""), body);
  return json({});
}

export function disableDemoMode() {
  safeStorage.del(MODE_KEY);
}

/** fetch بديل يمرّر الطلبات للخادم الحقيقي، أو للمحاكي في الوضع التجريبي */
export function createDemoAwareFetch(supabaseUrl: string): typeof fetch {
  const base = (() => { try { return new URL(supabaseUrl).origin; } catch { return supabaseUrl; } })();
  return async (input, init) => {
    const url = urlOf(input);
    if (url.origin !== base) return fetch(input, init);

    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));

    // تسجيل الدخول بحساب ديمو: الخادم الحقيقي أولاً، ثم الوضع التجريبي
    if (url.pathname.endsWith("/auth/v1/token") && url.searchParams.get("grant_type") === "password") {
      const body = await readBody(input, init);
      let creds: { email?: string; password?: string } = {};
      try { creds = JSON.parse(body ?? "{}"); } catch { /* ignore */ }
      const email = String(creds.email ?? "").trim().toLowerCase();
      if (email in DEMO_USERS && creds.password === DEMO_PASSWORD) {
        if (!isDemoMode()) {
          try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), REAL_LOGIN_TIMEOUT_MS);
            const real = await fetch(input, { ...init, signal: ctrl.signal });
            clearTimeout(timer);
            if (real.ok) return real;
          } catch { /* الخادم غير متاح */ }
        }
        safeStorage.set(MODE_KEY, email);
        return json(demoSession(email as DemoEmail));
      }
      disableDemoMode();
      return fetch(input, init);
    }

    if (isDemoMode()) return handleDemo(method, url, headers, await readBody(input, init));
    return fetch(input, init);
  };
}
