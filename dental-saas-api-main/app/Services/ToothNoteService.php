<?php

namespace App\Services;

use App\Models\Patient;
use App\Models\PatientTreatmentTooth;
use App\Models\ToothNote;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;

class ToothNoteService
{
    /**
     * @return Collection<int, ToothNote>
     */
    public function listForPatient(Patient $patient): Collection
    {
        return $patient->toothNotes()
            ->with('createdBy')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * @param  array{patient_treatment_tooth_id: string, body: string}  $data
     */
    public function create(Patient $patient, array $data, User $author): ToothNote
    {
        $tooth = PatientTreatmentTooth::query()->findOrFail($data['patient_treatment_tooth_id']);

        $note = $patient->toothNotes()->make([
            'patient_treatment_tooth_id' => $tooth->id,
            'tooth_number' => $tooth->tooth_number,
            'body' => $data['body'],
        ]);
        $note->created_by = $author->id;
        $note->save();

        return $note->load('createdBy');
    }

    public function delete(ToothNote $toothNote): void
    {
        $toothNote->delete();
    }
}
