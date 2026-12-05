import { MigrationInterface, QueryRunner } from "typeorm";

/** Keeps existing installations compatible with the nursing matriculation model. */
export class RenameCandidateIdentifiers1790000000000 implements MigrationInterface {
  name = "RenameCandidateIdentifiers1790000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'candidate' AND column_name = 'examNumber')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'candidate' AND column_name = 'matricNumber')
        THEN ALTER TABLE "candidate" RENAME COLUMN "examNumber" TO "matricNumber"; END IF;
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'candidate' AND column_name = 'waecResultUrl')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'candidate' AND column_name = 'admissionDocumentUrl')
        THEN ALTER TABLE "candidate" RENAME COLUMN "waecResultUrl" TO "admissionDocumentUrl"; END IF;
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'user' AND column_name = 'examNumber')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'user' AND column_name = 'matricNumber')
        THEN ALTER TABLE "user" RENAME COLUMN "examNumber" TO "matricNumber"; END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'user' AND column_name = 'matricNumber')
        THEN ALTER TABLE "user" ADD COLUMN "matricNumber" character varying(100); END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'candidate' AND column_name = 'matricNumber')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'candidate' AND column_name = 'examNumber')
        THEN ALTER TABLE "candidate" RENAME COLUMN "matricNumber" TO "examNumber"; END IF;
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'candidate' AND column_name = 'admissionDocumentUrl')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'candidate' AND column_name = 'waecResultUrl')
        THEN ALTER TABLE "candidate" RENAME COLUMN "admissionDocumentUrl" TO "waecResultUrl"; END IF;
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'user' AND column_name = 'matricNumber')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'user' AND column_name = 'examNumber')
        THEN ALTER TABLE "user" RENAME COLUMN "matricNumber" TO "examNumber"; END IF;
      END $$;
    `);
  }
}
