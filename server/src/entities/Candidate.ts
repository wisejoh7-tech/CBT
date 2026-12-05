import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from "typeorm";

@Entity()
export class Candidate {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 50, unique: true })
  matricNumber!: string;

  @Column({ type: "varchar", length: 255 })
  fullName!: string;

  @Column({ type: "varchar", length: 255, unique: true })
  email!: string;

  @Column({ type: "varchar", length: 20, nullable: true, unique: true })
  phoneNumber?: string;

  @Column({ type: "varchar", length: 255, nullable: true, select: false })
  password?: string;

  @Column({ type: "date", nullable: true })
  dateOfBirth?: string;

  @Column({ type: "varchar", length: 50, default: "active" })
  status!: string;

  @Column({ type: "boolean", default: false })
  thumbprinted!: boolean;

  @Column({ type: "text", nullable: true })
  thumbprintData?: string;

  @Column({ type: "text", nullable: true })
  faceUrl?: string;

  @Column({ type: "text", nullable: true })
  admissionDocumentUrl?: string;

  @Column({ type: "varchar", length: 50, nullable: true })
  pin?: string;

  @Column({ type: "varchar", length: 45, nullable: true })
  assignedIp?: string;

  @Column({ type: "varchar", length: 20, nullable: true })
  assignedSeatNumber?: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  examVenue?: string;

  @Column({ type: "varchar", length: 50, nullable: true })
  assignedExamId?: string;

  @Column({ type: "date", nullable: true })
  examDate?: string;

  @Column({ type: "time", nullable: true })
  examTime?: string;

  @Column({ type: "varchar", length: 100, nullable: true })
  stateOfOrigin?: string;

  @Column({ type: "varchar", length: 100, nullable: true })
  lga?: string;

  @Column({ type: "varchar", length: 100, nullable: true })
  country?: string;

  @Column({ type: "varchar", length: 100, nullable: true })
  city?: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  schoolAttended?: string;

  @Column({ type: "text", nullable: true })
  address?: string;

  @Column("simple-array")
  subjectCombination!: string[];

  @Column("simple-array", { default: "OBJ,OSCE" })
  examComponents!: ("OBJ" | "OSCE")[];

  @Column({ type: "boolean", default: false })
  isFeePaid!: boolean;

  @Column({ type: "decimal", precision: 15, scale: 2, default: 5000.00 })
  feeAmount!: number;

  @Column({ type: "varchar", length: 100, nullable: true })
  paymentReference?: string;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;
}
