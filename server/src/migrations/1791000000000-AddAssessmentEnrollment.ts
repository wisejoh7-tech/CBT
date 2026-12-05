import { MigrationInterface, QueryRunner } from "typeorm";

/** Adds explicit enrollment and exam-type fields for OBJ and OSCE assessments. */
export class AddAssessmentEnrollment1791000000000 implements MigrationInterface {
  name = "AddAssessmentEnrollment1791000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "candidate"
      ADD COLUMN IF NOT EXISTS "examComponents" text NOT NULL DEFAULT 'OBJ,OSCE';
    `);
    await queryRunner.query(`
      ALTER TABLE "exam"
      ADD COLUMN IF NOT EXISTS "assessmentType" character varying(20) NOT NULL DEFAULT 'OBJ';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "exam" DROP COLUMN IF EXISTS "assessmentType"`);
    await queryRunner.query(`ALTER TABLE "candidate" DROP COLUMN IF EXISTS "examComponents"`);
  }
}
