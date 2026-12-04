import { ar } from "./dictionaries/ar";
import { en, Dictionary } from "./dictionaries/en";
import { getApiLocale } from "@/lib/api/apiLocale";

export type StaticMessageKey =
    | "common.networkError"
    | "common.requestFailedStatus"
    | "common.unexpectedError";

function resolveMessage(dict: Dictionary, path: string): string | undefined {
    const parts = path.split(".");
    let current: unknown = dict;

    for (const part of parts) {
        if (!current || typeof current !== "object" || !(part in current)) {
            return undefined;
        }
        current = (current as Record<string, unknown>)[part];
    }

    return typeof current === "string" ? current : undefined;
}

export function getStaticMessage(key: StaticMessageKey, locale?: string): string {
    const resolvedLocale = locale ?? getApiLocale();
    const dict = resolvedLocale.startsWith("ar") ? ar : en;
    return resolveMessage(dict, key) ?? resolveMessage(en, key) ?? key;
}
