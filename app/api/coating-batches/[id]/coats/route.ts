import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  try {
    const { id: rawId } = await context.params;
    const batchId = Number(rawId);
    const body = await request.json();
    const coatType = body.coatType === "top" ? "top" : "base";
    const coatNumber = Number(body.coatNumber);
    const recoat = body.recoat === true;
    const notes = String(body.notes || "").trim();
    if (!Number.isSafeInteger(batchId) || batchId <= 0) return Response.json({ error: "Invalid coating record." }, { status: 400 });
    if (!Number.isSafeInteger(coatNumber) || coatNumber < 1 || coatNumber > 4) return Response.json({ error: "Select a valid coat number." }, { status: 400 });
    if (notes.length > 500) return Response.json({ error: "Notes must be 500 characters or fewer." }, { status: 400 });
    if (recoat && !notes) return Response.json({ error: "Add a short reason for recording a recoat." }, { status: 400 });

    const sql = await db();
    const result = await sql.begin(async tx => {
      const [batch] = await tx`
        SELECT b.id,b.required_coats,b.required_top_coats,b.material,b.quantity,b.created_at,
          t.id AS moved_trolley_id,t.trolley_no,t.paint_type,t.moved_at
        FROM coating_batches b JOIN trolleys t ON t.id=b.moved_trolley_id
        WHERE b.id=${batchId} AND NOT EXISTS (SELECT 1 FROM coating_report r WHERE r.batch_id=b.id)
        FOR UPDATE OF b
      `;
      if (!batch) throw new Error("COATING_RECORD_NOT_FOUND");

      const previous = await tx`
        SELECT coat_type,coat_number,MAX(attempt_number)::int AS latest_attempt
        FROM coating_events WHERE batch_id=${batchId}
        GROUP BY coat_type,coat_number ORDER BY coat_type,coat_number
      `;
      const baseStages = previous.filter(row => row.coat_type === "base").map(row => Number(row.coat_number));
      const topStages = previous.filter(row => row.coat_type === "top").map(row => Number(row.coat_number));
      const requiredBase = Number(batch.required_coats);
      const requiredTop = Number(batch.required_top_coats);

      if (recoat) {
        const existing = coatType === "base" ? baseStages : topStages;
        if (!existing.includes(coatNumber)) throw new Error("RECOAT_STAGE_INVALID");
      } else if (coatType === "base") {
        if (topStages.length > 0 || coatNumber !== baseStages.length + 1 || coatNumber > requiredBase) throw new Error("COAT_SEQUENCE_INVALID");
      } else {
        if (baseStages.length < requiredBase || coatNumber !== topStages.length + 1 || coatNumber > requiredTop) throw new Error("COAT_SEQUENCE_INVALID");
      }

      const previousAttempt = previous.find(row => row.coat_type === coatType && Number(row.coat_number) === coatNumber);
      const attemptNumber = previousAttempt ? Number(previousAttempt.latest_attempt) + 1 : 1;
      const [created] = await tx`
        INSERT INTO coating_events(batch_id,coat_type,coat_number,attempt_number,notes,recorded_by)
        VALUES(${batchId},${coatType},${coatNumber},${attemptNumber},${notes},${user.id})
        RETURNING id,coat_type,coat_number,attempt_number,notes,recorded_at
      `;

      const appliedBase = baseStages.length + (coatType === "base" && !recoat ? 1 : 0);
      const appliedTop = topStages.length + (coatType === "top" && !recoat ? 1 : 0);
      const isComplete = appliedBase >= requiredBase && appliedTop >= requiredTop;
      if (isComplete) {
        const [applicationCount] = await tx`SELECT COUNT(*)::int AS total FROM coating_events WHERE batch_id=${batchId}`;
        await tx`
          INSERT INTO coating_report(
            batch_id,moved_trolley_id,trolley_no,paint_type,material,quantity,required_coats,required_top_coats,
            completed_coats,applied_top_coats,total_applications,moved_at,batch_created_at,completed_at,completed_by
          )
          VALUES(
            ${batch.id},${batch.moved_trolley_id},${batch.trolley_no},${batch.paint_type},${batch.material},${batch.quantity},
            ${requiredBase},${requiredTop},${appliedBase},${appliedTop},${applicationCount.total},${batch.moved_at},${batch.created_at},NOW(),${user.id}
          ) ON CONFLICT(batch_id) DO NOTHING
        `;
      }
      return { created, isComplete };
    });
    return Response.json({ ...result.created, completed: result.isComplete }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "COATING_RECORD_NOT_FOUND") return Response.json({ error: "Coating record was not found or is already complete." }, { status: 404 });
    if (error instanceof Error && error.message === "COAT_SEQUENCE_INVALID") return Response.json({ error: "Finish base coats in order before recording the next required coat or top coat." }, { status: 409 });
    if (error instanceof Error && error.message === "RECOAT_STAGE_INVALID") return Response.json({ error: "A recoat can only be recorded for a coat already applied." }, { status: 409 });
    console.error("Coating event error", error);
    return Response.json({ error: "Could not record this coat." }, { status: 500 });
  }
}