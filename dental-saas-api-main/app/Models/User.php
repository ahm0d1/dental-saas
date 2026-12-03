<?php

namespace App\Models;

use App\Enums\UserRole;
use App\Models\Concerns\BelongsToTenant;
use App\Models\Concerns\HasClinicRoles;
use App\Notifications\ResetPasswordNotification;
use App\Support\Roles\ClinicMembershipSync;
use App\Support\Roles\ClinicPermissionGate;
use App\Support\SchemaColumns;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Str;
use Laravel\Sanctum\HasApiTokens;
use Laravel\Sanctum\PersonalAccessToken as SanctumToken;

/**
 * @property string $id
 * @property string $name
 * @property string $email
 * @property string|null $phone
 * @property bool $is_active
 * @property string|null $tenant_id
 * @property string|null $locale
 * @property UserRole|null $role
 * @property list<string>|null $working_days
 * @property string|null $avatar_url
 * @property-read Tenant|null $tenant
 * @property-read Collection<int, ClinicMember> $clinicMembers
 */
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use BelongsToTenant, HasApiTokens, HasClinicRoles, HasFactory, HasUuids, Notifiable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'phone',
        'avatar_url',
        'password_hash',
        'role',
        'locale',
        'working_days',
        'is_active',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password_hash',
        'remember_token',
    ];

    /**
     * Get the password for the user.
     */
    public function getAuthPassword()
    {
        return $this->password_hash;
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'is_active' => 'boolean',
            'accepts_online_booking' => 'boolean',
            'role' => UserRole::class,
            'working_days' => 'array',
        ];
    }

    /**
     * @param  Builder<User>  $query
     * @return Builder<User>
     */
    public function scopeWorkingOn(Builder $query, string $day): Builder
    {
        return $query->whereJsonContains('working_days', $day);
    }

    protected static function booted(): void
    {
        static::creating(function (User $user): void {
            if ($user->public_id === null && SchemaColumns::has('users', 'public_id')) {
                $user->public_id = (string) Str::uuid();
            }
        });

        static::created(function (User $user): void {
            ClinicMembershipSync::attachLegacyRole($user);
        });
    }

    // Relationships
    public function appointments(): HasMany
    {
        return $this->hasMany(Appointment::class, 'doctor_id');
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class);
    }

    public function toothRecords(): HasMany
    {
        return $this->hasMany(ToothRecord::class, 'recorded_by');
    }

    /**
     * @return BelongsTo<Tenant, $this>
     */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    /**
     * Sign out every other device. The token used for this request stays valid.
     */
    public function revokeOtherTokens(): void
    {
        $current = $this->currentAccessToken();

        $this->tokens()
            ->when(
                self::isPersistedAccessToken($current),
                fn ($query) => $query->whereKeyNot($current->getKey()),
            )
            ->delete();
    }

    /**
     * Session auth uses a transient token that is not a row in personal_access_tokens.
     */
    private static function isPersistedAccessToken(mixed $token): bool
    {
        return $token instanceof SanctumToken;
    }

    public function sendPasswordResetNotification($token): void
    {
        $this->notify(new ResetPasswordNotification($token, $this->email));
    }

    public function canAccessClinicalData(): bool
    {
        return $this->hasClinicRole(UserRole::DOCTOR);
    }

    public function canManageFinance(): bool
    {
        return $this->hasAnyClinicRole([UserRole::DOCTOR, UserRole::RECEPTIONIST]);
    }

    /**
     * Role check first. A saved clinic override replaces that answer for this permission.
     */
    public function clinicCan(string $permission, bool $roleAllows): bool
    {
        // A module the clinic does not have is closed for everyone, the owner included.
        if (app(ClinicPermissionGate::class)->clinicOf($this)?->allowsPermission($permission) === false) {
            return false;
        }

        if ($this->isOwner()) {
            return true;
        }

        return app(ClinicPermissionGate::class)->override($this, $permission) ?? $roleAllows;
    }
}
