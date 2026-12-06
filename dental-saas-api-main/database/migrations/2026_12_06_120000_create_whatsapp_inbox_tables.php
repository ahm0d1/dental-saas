<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('whatsapp_conversations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            // WhatsApp chat id, e.g. 201012345678@c.us
            $table->string('chat_id');
            $table->string('phone_e164')->nullable();
            // The name WhatsApp reports for the contact (push name).
            $table->string('contact_name')->nullable();
            $table->foreignUuid('patient_id')->nullable()->constrained('patients')->nullOnDelete();
            // Staff label: new | booking | follow_up | done | other
            $table->string('label')->default('new');
            $table->timestamp('last_message_at')->nullable();
            $table->string('last_message_preview', 300)->nullable();
            $table->boolean('last_message_from_me')->default(false);
            $table->unsignedInteger('unread_count')->default(0);
            $table->boolean('is_pinned')->default(false);
            $table->boolean('is_archived')->default(false);
            $table->timestamps();

            $table->unique(['tenant_id', 'chat_id']);
            $table->index(['tenant_id', 'last_message_at']);
            $table->index(['tenant_id', 'unread_count']);
        });

        Schema::create('whatsapp_inbox_messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('conversation_id')->constrained('whatsapp_conversations')->cascadeOnDelete();
            // in = received from the contact, out = sent from the clinic number
            $table->string('direction', 3);
            $table->text('body');
            // text | image | document | audio | video | other
            $table->string('kind')->default('text');
            $table->string('status');
            $table->string('waha_message_id')->nullable()->index();
            $table->foreignUuid('sent_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('received_at')->nullable();
            $table->timestamps();

            $table->index(['conversation_id', 'created_at']);
            $table->index(['tenant_id', 'created_at']);
        });

        Schema::create('whatsapp_tags', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('name', 60);
            $table->string('color', 20)->default('gray');
            $table->timestamps();

            $table->unique(['tenant_id', 'name']);
        });

        Schema::create('whatsapp_conversation_tag', function (Blueprint $table) {
            $table->foreignUuid('conversation_id')->constrained('whatsapp_conversations')->cascadeOnDelete();
            $table->foreignUuid('tag_id')->constrained('whatsapp_tags')->cascadeOnDelete();

            $table->primary(['conversation_id', 'tag_id']);
        });

        Schema::create('whatsapp_quick_replies', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('title', 80);
            $table->text('body');
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();

            $table->index(['tenant_id', 'sort_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('whatsapp_quick_replies');
        Schema::dropIfExists('whatsapp_conversation_tag');
        Schema::dropIfExists('whatsapp_tags');
        Schema::dropIfExists('whatsapp_inbox_messages');
        Schema::dropIfExists('whatsapp_conversations');
    }
};
