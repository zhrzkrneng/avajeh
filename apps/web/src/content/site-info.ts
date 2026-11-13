/**
 * اطلاعاتی که فقط مالک پروژه می‌تواند بدهد. تا مقدار هر بخش null است، آن بخش در سایت نمایش داده نمی‌شود
 * (هیچ اطلاعات ساختگی منتشر نمی‌شود — CLAUDE.md). پیوند پانویس «درباره» و «همکاری» هم تا آن زمان پنهان است.
 */
export const SITE_INFO = {
  /** داستان و هدف آواژه (یک یا چند بند) */
  aboutStory: null as string[] | null,
  /** معرفی تیم یا مدیر مسئول (اختیاری) */
  aboutTeam: null as string | null,
  /** نام حقوقی و شماره‌ی ثبت / شناسه‌ی ملی */
  legalName: null as string | null,
  registrationNo: null as string | null,
  /** همکاری با ناشران و گویندگان */
  partnerShare: null as string | null,
  partnerReporting: null as string | null,
  partnerPublishTime: null as string | null,
  partnerEmail: null as string | null,
  partnerPhone: null as string | null,
};

export const hasAbout = () => !!SITE_INFO.aboutStory?.length;
export const hasPartners = () => !!(SITE_INFO.partnerEmail || SITE_INFO.partnerPhone);
