import { en } from './messages/en';
export type { ReadyLocale, SupportedReadyLocale } from './languages';

type DeepString<T> = T extends string
  ? string
  : T extends object
    ? { [K in keyof T]: DeepString<T[K]> }
    : T;

export type TranslationDictionary = DeepString<typeof en>;

type Join<K, P> = K extends string | number
  ? P extends string | number
    ? `${K}.${P}`
    : never
  : never;

type Prev = [never, 0, 1, 2, 3, 4];

export type Leaves<T, D extends number = 4> = [D] extends [never]
  ? never
  : T extends string
    ? ''
    : T extends object
      ? {
          [K in keyof T]-?: K extends string
            ? T[K] extends string
              ? K
              : Join<K, Leaves<T[K], Prev[D]>>
            : never;
        }[keyof T]
      : never;

export type TranslationKey = Leaves<TranslationDictionary>;
export type TranslationParams = Record<string, string | number | boolean | null | undefined>;
