<?php

use App\Models\User;
use Illuminate\Support\Facades\Broadcast;

// Ids are UUIDs: compare them as strings. An (int) cast turns most of them into the same small number.
Broadcast::channel('App.Models.User.{id}', function ($user, $id) {
    return $user instanceof User && (string) $user->id === (string) $id;
}, ['guards' => ['sanctum']]);

Broadcast::channel('tenant.{tenantId}.doctor.{doctorId}', function ($user, $tenantId, $doctorId) {
    return $user instanceof User
        && (string) $user->tenant_id === (string) $tenantId
        && (string) $user->id === (string) $doctorId;
}, ['guards' => ['sanctum']]);
