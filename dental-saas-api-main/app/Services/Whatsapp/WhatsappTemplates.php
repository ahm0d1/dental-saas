<?php

namespace App\Services\Whatsapp;

use InvalidArgumentException;

final class WhatsappTemplates
{
    public const PLACEHOLDERS = [
        'patient_name',
        'clinic_name',
        'appointment_date',
        'appointment_time',
        'doctor_name',
    ];

    public const CONFIRMATION = "أهلاً {{patient_name}} 🌸\nتم تأكيد حجزك في {{clinic_name}}.\nموعدك يوم {{appointment_date}} الساعة {{appointment_time}} مع {{doctor_name}}.\nنتمنى لك زيارة سعيدة!";

    public const REMINDER = "مرحباً {{patient_name}} 🌸\nنذكرك بموعدك في {{clinic_name}} يوم {{appointment_date}} الساعة {{appointment_time}} مع {{doctor_name}}.\nنتمنى لك يومًا سعيدًا!";

    public static function assertValid(string $template): string
    {
        $template = trim($template);
        if ($template === '' || mb_strlen($template) > 2000) {
            throw new InvalidArgumentException('Template must be between 1 and 2000 characters.');
        }

        preg_match_all('/\{\{\s*([^{}]+?)\s*\}\}/u', $template, $matches);
        foreach ($matches[1] as $name) {
            if (! in_array($name, self::PLACEHOLDERS, true)) {
                throw new InvalidArgumentException('Unknown template placeholder: '.$name);
            }
        }

        return $template;
    }

    /**
     * @param  array<string, string>  $values
     */
    public static function render(string $template, array $values): string
    {
        // Same rule as assertValid(): spaces inside the braces are allowed.
        $rendered = preg_replace_callback(
            '/\{\{\s*([^{}]+?)\s*\}\}/u',
            // An unknown name (e.g. the retired {{clinic_address}} in an old template)
            // becomes empty so raw braces never reach a patient.
            fn (array $match): string => in_array($match[1], self::PLACEHOLDERS, true)
                ? ($values[$match[1]] ?? '')
                : '',
            $template,
        ) ?? $template;

        return trim(preg_replace("/[ \t]+\n/u", "\n", $rendered) ?? $rendered);
    }
}
