import { z } from "zod";

export const MINIMUM_ACCOUNT_AGE = 13;
export const SIGNUP_AGE_DECLARATION = "I confirm that I am 13 years old or older.";
export const SIGNUP_GUARDIAN_DECLARATION = "If I am under 18, I have permission from my parent or guardian to use FacingFace.";

// Self-declaration, not verified age or parental consent. No date of birth,
// birth year or identity document is requested or persisted by this gate.
export const registrationInputSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  origin: z.string().url().optional(),
  ageDeclarationAccepted: z.literal(true, {
    error: "Please confirm that you are 13 years old or older and meet the eligibility requirements.",
  }),
});
