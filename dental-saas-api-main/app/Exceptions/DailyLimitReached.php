<?php

namespace App\Exceptions;

use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class DailyLimitReached extends ValidationException
{
    public function __construct(
        public readonly string $tenantId,
        public readonly string $e164,
        public readonly ?string $ip,
    ) {
        parent::__construct(
            tap(Validator::make([], []), function ($validator): void {
                $validator->errors()->add('phone', __('errors.daily_limit_reached'));
            }),
            null,
            'daily_limit_reached',
        );
    }
}
