# FacingFace — sign-up age declaration and child-safety update

Prepared from `facingface.com-GitHub-25-Nov-26.zip` on 26 November 2026. This is the complete supplied website source with the additions below. It is not a new Android AAB or iOS IPA. Nothing was deployed, submitted to Google Play or changed in the production database/media.

## Included changes

New email sign-ups require an unchecked declaration: **“I confirm that I am 13 years old or older.”** The same declaration includes: **“If I am under 18, I have permission from my parent or guardian to use FacingFace.”** The submit button remains disabled until selected, and the registration API rejects missing, false or coerced values. Existing email verification remains required. Existing accounts and sign-in flows are unchanged.

This is self-declaration, not independently verified age or parental consent. It does not collect a birthday, birth year, identity document or separate age record. Existing birthday/profile fields are unchanged. This gate does not by itself satisfy every country's age-assurance or parental-consent requirements.

The public `/child-safety` page explicitly prohibits CSAE/CSAM, grooming, sexual solicitation, sextortion and trafficking. It contains reporting instructions, enforcement standards, the authority-reporting responsibility and the designated contact. The page returns complete read-only HTML without login or JavaScript, and is also available through client-side navigation. Links are included in sign-up, Help, Terms and the public legal footer. Existing red branding is preserved.

Posts and comments have a **Child Safety / Abuse or Exploitation** report reason. Reports use the existing administrator report queue. Contact & Support has the same dedicated topic; `/contact-support?topic=child-safety` selects it. These support reports use the existing database inbox and administrator notifications. Child-safety email alerts omit sensitive report text and content previews and direct authorized administrators to the app inbox. No suspected illegal material should be attached or copied into reports.

No new tables, columns or migrations were introduced. Existing subscriptions, profile-photo storage, account deletion, media and app package IDs are unchanged.

## Play Console values — after the page is actually live

**Safety standards URL:** `https://www.facingface.com/child-safety`

**Designated contact:** Biswasdip Limbu — `biswasdip@ymail.com`, matching the developer contact selected in the provided Console screenshot.

Do not treat this URL as active until the website update has been deployed and the page can be opened publicly. The current live site was not updated by this task.

## Operator responsibilities before ticking the declarations

The operator must monitor the designated inbox and both the administrator report queue and Contact & Support inbox. Verify the deployed in-app report flow using harmless test content only. Never use or upload real CSAM as a test.

On a child-safety concern, an authorized administrator should triage it promptly, record the relevant identifiers and assessment, restrict access when needed, and use the existing moderation controls to remove/disable confirmed prohibited material and address the accounts involved. Do not publish accusations or disclose the reporter to the reported person. A report is not automatic proof.

For confirmed CSAM, the responsible contact must follow the laws applicable to FacingFace and make required reports through the relevant national/regional authority's official channel, or NCMEC where applicable. Obtain jurisdiction-appropriate professional advice if the responsible reporting route or legal duty is unclear. Record required actions and lawful preservation requests securely; do not forward illegal material by ordinary email or keep unnecessary copies. If a child faces immediate danger, contact emergency services/law enforcement.

Publishing a page or selecting an age checkbox does not establish operational compliance. The second Google Play checkbox must be selected only once the operator actually has and follows the required handling and authority-reporting process. This update does not automatically report to authorities and does not guarantee Google approval.

## Official sources

- Google Play Child Safety Standards: https://support.google.com/googleplay/android-developer/answer/14747720?hl=en
- Full Google Play policy: https://support.google.com/googleplay/android-developer/answer/14585136?hl=en

## Validation completed

TypeScript passed. The production build passed, with the existing non-blocking large-bundle warning. The database-free test suite passed: 371 tests passed and 11 were skipped. The additions include actual HTTP tests for the public policy page and fully mocked registration/API and child-safety notification tests.

A local browser test at 360 px phone width and 1280 px desktop width confirmed that the declaration starts unchecked, blocks submission until selected, sends literal true when selected, collects no birthday fields and preserves the check-your-email step. Public policy navigation and reporting links passed, with no browser page errors or horizontal overflow. All browser API calls were mocked; no real account or email was created.

The archive preserves every file supplied in the original ZIP, changing only the sign-up/safety-related source files. Package versions, lockfile, schema, migrations and existing media/profile-photo code remain unchanged. Local dependencies, build output, logs, screenshots, browser scripts and environment secrets are not included.
