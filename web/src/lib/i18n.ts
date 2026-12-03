import type { Locale } from "date-fns";
import { uk as dateFnsUk } from "date-fns/locale";
import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import {
  uk as dayPickerUk,
  type DayPickerLocale,
} from "react-day-picker/locale";
import { initReactI18next } from "react-i18next";

import { en } from "@/locales/en";
import { uk } from "@/locales/uk";

export const languages = [
  { code: "uk", name: "Українська" },
  { code: "en", name: "English" },
] as const;

export type Language = (typeof languages)[number]["code"];

export const intlLocales: Record<Language, string> = { uk: "uk", en: "en-GB" };
export const dateFnsLocales: Record<Language, Locale | undefined> = {
  uk: dateFnsUk,
  en: undefined,
};
export const dayPickerLocales: Record<Language, DayPickerLocale | undefined> = {
  uk: dayPickerUk,
  en: undefined,
};

type PluralBase<Key> = Key extends `${infer Base}_other` ? Base : never;

// Ukrainian plurals need "few" and "many" forms next to the English "one" and "other"
export type TranslationsLike<Source> = {
  [Key in keyof Source]: Source[Key] extends string
    ? string
    : TranslationsLike<Source[Key]>;
} & {
  [Key in keyof Source as `${PluralBase<Key>}_${"few" | "many"}`]: string;
};

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof en };
  }
}

i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
});

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { uk: { translation: uk }, en: { translation: en } },
    supportedLngs: languages.map((language) => language.code),
    fallbackLng: "uk",
    detection: { order: ["localStorage"], caches: ["localStorage"] },
    interpolation: { escapeValue: false },
  });
