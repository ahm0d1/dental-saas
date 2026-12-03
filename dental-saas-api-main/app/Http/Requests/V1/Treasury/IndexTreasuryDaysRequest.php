<?php

namespace App\Http\Requests\V1\Treasury;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Validator;

/**
 * Owner history. Access (treasury:history) is checked in the controller.
 */
class IndexTreasuryDaysRequest extends FormRequest
{
    public const MAX_DAYS = 93;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            $days = Carbon::parse((string) $this->input('from'))->diffInDays(Carbon::parse((string) $this->input('to'))) + 1;

            if ($days > self::MAX_DAYS) {
                $validator->errors()->add('to', __('treasury.range_too_long', ['days' => self::MAX_DAYS]));
            }
        });
    }
}
