export const CHILD_SAFETY_PATH = "/child-safety";
export const CHILD_SAFETY_TITLE = "FacingFace Child Safety Standards";
export const CHILD_SAFETY_UPDATED = "26 November 2026";
export const CHILD_SAFETY_CONTACT = "biswasdip@ymail.com";
export const CHILD_SAFETY_SUPPORT_TOPIC = "Child Safety / Abuse or Exploitation";
export const CHILD_SAFETY_REPORT_REASON = "child_safety";

export const CHILD_SAFETY_INTRO = "These standards apply to FacingFace.com, FacingFace Chat and the FacingFace mobile apps, including posts, comments, profiles, groups, pages, messages and live content. FacingFace prohibits child sexual abuse and exploitation (CSAE) and child sexual abuse material (CSAM). For these standards, a child is anyone under 18.";

export const CHILD_SAFETY_SECTIONS = [
  {
    id: "prohibited-conduct",
    title: "1. Prohibited content and conduct",
    paragraphs: ["Users must not create, upload, share, request, promote or facilitate child sexual abuse or exploitation. These prohibitions apply to real, manipulated, synthetic and AI-generated content."],
    bullets: [
      "Child sexual abuse material, sexualized depictions of children, or links directing people to such material.",
      "Grooming, sexual solicitation, sexual conversations directed at children, or requests for intimate images of a child.",
      "Sextortion, threats, blackmail, or trading intimate material involving a child.",
      "Child trafficking or facilitating commercial sexual exploitation of children.",
      "Predatory behaviour, encouraging abuse, or attempts to use FacingFace to arrange or conceal exploitation.",
    ],
  },
  {
    id: "eligibility",
    title: "2. Minimum age and safer participation",
    paragraphs: [
      "You must be 13 years old or older to create a FacingFace account. New registrants must affirm this requirement. Users under 18 must have permission from a parent or guardian. The sign-up checkbox is a self-declaration; it is not identity-based age verification or a verified parental-consent process.",
      "Do not share passwords, private location details or intimate images. Use blocking and reporting controls if another user makes you uncomfortable. Accounts found to be operated by children under 13 are not permitted and are subject to restriction or removal.",
    ],
    bullets: [],
  },
  {
    id: "reporting",
    title: "3. How to report a child-safety concern",
    paragraphs: [
      "Inside FacingFace, open a post's three-dot menu and select Report, or use the report control on a comment. Choose Child Safety / Abuse or Exploitation. For concerns about profiles, messages, groups, pages, live content or other situations, open Contact & Support and choose the same child-safety topic. These reports are saved for administrator review.",
      "Include the relevant FacingFace link or account/content identifier, an approximate date, and a short description. Do not download, re-upload, forward or attach suspected CSAM. Do not investigate or confront the person yourself. You may also email the designated child-safety contact below, including when you cannot sign in.",
      "FacingFace is not an emergency service. If a child is in immediate danger, contact local emergency services or law enforcement without waiting for a FacingFace response.",
    ],
    bullets: [],
  },
  {
    id: "response",
    title: "4. Review, removal and enforcement",
    paragraphs: [
      "The responsible administrator must review child-safety reports promptly and prioritize credible risks to children. After obtaining actual knowledge of CSAM, FacingFace will take appropriate action to remove or disable access to it and address the accounts involved, in accordance with applicable law.",
      "Actions may include restricting or suspending accounts, removing prohibited material, and preventing further distribution. A report is an allegation, not automatic proof; authorized review determines the appropriate action. Automated moderation is not a substitute for human review and cannot guarantee detection of every harmful item.",
      "Sensitive report details must be handled only by authorized people, shared only as necessary, and retained only as required for safety, legal obligations or a lawful preservation request. Suspected illegal material must not be copied into ordinary support messages or circulated by email.",
    ],
    bullets: [],
  },
  {
    id: "authority-reporting",
    title: "5. Reporting to relevant authorities",
    paragraphs: [
      "FacingFace's responsible child-safety contact must maintain a process to report confirmed CSAM to the appropriate regional or national authority, or to the National Center for Missing & Exploited Children where applicable, in accordance with the laws that apply to FacingFace. The process includes assessing the report, restricting access, making required reports through official channels, and following lawful preservation requests.",
      "Authority reporting is handled by the responsible operator; it is not automatically performed by the app. FacingFace will cooperate with valid requests from law enforcement and relevant child-protection authorities in accordance with applicable law.",
    ],
    bullets: [],
  },
  {
    id: "contact",
    title: "6. Designated child-safety contact",
    paragraphs: [
      `The designated child-safety contact is Biswasdip Limbu at ${CHILD_SAFETY_CONTACT}. This contact is responsible for receiving child-safety concerns and Google Play notifications, explaining FacingFace's review and enforcement procedures, and coordinating action and legally required reporting.`,
      "These standards form part of FacingFace's Terms of Service. Publishing them does not replace the operator's responsibility to monitor reports, enforce the standards and meet applicable child-safety laws.",
    ],
    bullets: [],
  },
] as const;
