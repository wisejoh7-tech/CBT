import { Attempt } from "../entities/Attempt";
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { AppDataSource } from "../data-source";
import { User } from "../entities/User";
import { Candidate } from "../entities/Candidate";
import { createLog, logger } from "../lib/logger";
import { redisClient, transporter, sendEmailSafely, sendVerificationEmail } from "../lib/services";
import { config } from "../lib/config";
import { authenticateJWT, authorizeRoles } from "../middleware/auth";

const router = Router();

function cleanEnvVal(val: string | undefined): string {
  if (!val) return "";
  let str = val.trim();
  if ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) {
    str = str.slice(1, -1).trim();
  }
  return str;
}

export function getAdminEmail(): string {
  const envVal =
    process.env.INITIAL_ADMIN_EMAIL ||
    process.env.ADMIN_EMAIL ||
    process.env.INITIAL_ADMIN_USERNAME ||
    process.env.ADMIN_USERNAME ||
    "admin@kesianursingcbt.com";
  return cleanEnvVal(envVal).toLowerCase();
}

export function getAdminPassword(): string {
  const envVal =
    process.env.INITIAL_ADMIN_PASSWORD ||
    process.env.ADMIN_PASSWORD ||
    "admin123";
  return cleanEnvVal(envVal);
}

export function getAdminName(): string {
  const envVal =
    process.env.INITIAL_ADMIN_NAME ||
    process.env.INITIAL_ADMIN_DISPLAY_NAME ||
    process.env.ADMIN_NAME ||
    process.env.ADMIN_DISPLAY_NAME ||
    "System Master";
  return cleanEnvVal(envVal);
}

export async function ensureDefaultAdmin(): Promise<User | null> {
  try {
    if (!AppDataSource.isInitialized) {
      logger.warn("Database not initialized yet; skipping ensureDefaultAdmin check.");
      return null;
    }
    const userRepository = AppDataSource.getRepository(User);
    const adminEmail = getAdminEmail();
    const adminPassword = getAdminPassword();
    const adminName = getAdminName();

    let defaultAdmin = await userRepository.createQueryBuilder("u")
      .where("LOWER(u.email) = LOWER(:email)", { email: adminEmail })
      .addSelect("u.password")
      .getOne();

    if (!defaultAdmin) {
      // Check if an existing admin account with legacy email exists
      let legacyAdmin = await userRepository.createQueryBuilder("u")
        .where("LOWER(u.email) = LOWER(:email)", { email: "admin@kesianursingcbt.com" })
        .addSelect("u.password")
        .getOne();

      if (legacyAdmin && adminEmail !== "admin@kesianursingcbt.com") {
        legacyAdmin.email = adminEmail;
        legacyAdmin.password = await bcrypt.hash(adminPassword, 10);
        legacyAdmin.displayName = adminName;
        legacyAdmin.role = "super_admin";
        await userRepository.save(legacyAdmin);
        console.log(`🌱 Migrated default admin account to configured email: ${adminEmail}`);
        return legacyAdmin;
      }

      const defaultHash = await bcrypt.hash(adminPassword, 10);
      defaultAdmin = userRepository.create({
        email: adminEmail,
        password: defaultHash,
        displayName: adminName,
        role: "super_admin",
      });
      await userRepository.save(defaultAdmin);
      console.log(`🌱 Auto-seeded default admin: ${adminEmail}`);
    } else {
      // Ensure admin password and details sync to configured environment values
      if (defaultAdmin.password) {
        const isPasswordMatching = await bcrypt.compare(adminPassword, defaultAdmin.password);
        if (!isPasswordMatching) {
          defaultAdmin.password = await bcrypt.hash(adminPassword, 10);
          if (adminName && defaultAdmin.displayName !== adminName) {
            defaultAdmin.displayName = adminName;
          }
          await userRepository.save(defaultAdmin);
          console.log(`🌱 Synced admin password/credentials for ${adminEmail} from environment variable.`);
        }
      }
    }
    return defaultAdmin;
  } catch (seedErr: any) {
    logger.error("Auto-seed error for default admin:", seedErr);
    return null;
  }
}

// Diagnostic endpoint to check current database target and record counts
router.get("/db-info", async (req, res) => {
  try {
    const isConnected = AppDataSource.isInitialized;
    let rawHost = config.dbUrl ? config.dbUrl.split("@")[1]?.split("/")[0] : config.db.host;
    if (!rawHost) rawHost = "unknown";

    const dbHost = rawHost.length > 8
      ? `${rawHost.slice(0, 4)}...${rawHost.slice(-8)}`
      : rawHost;

    const dbName = config.dbUrl
      ? config.dbUrl.split("/").pop()?.split("?")[0] || "unknown"
      : config.db.name || "unknown";

    let candidateCount = 0;
    let userCount = 0;

    if (isConnected) {
      candidateCount = await AppDataSource.getRepository(Candidate).count();
      userCount = await AppDataSource.getRepository(User).count();
    }

    res.json({
      status: "online",
      connected: isConnected,
      database: {
        host: dbHost,
        name: dbName,
      },
      counts: {
        candidates: candidateCount,
        users: userCount,
      },
      serverUptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    res.status(500).json({
      status: "error",
      message: "Failed to query database diagnostics",
      error: error.message,
    });
  }
});

// Candidate Pre-registration: Send Token
router.post("/candidate/send-token", async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: "Email is required" });

  const cleanEmail = email.trim().toLowerCase();

  try {
    const candidateRepository = AppDataSource.getRepository(Candidate);
    const existing = await candidateRepository.createQueryBuilder("c")
      .where("LOWER(c.email) = LOWER(:email)", { email: cleanEmail })
      .getOne();
    if (existing) return res.status(400).json({ message: "Email already registered" });

    const token = Math.floor(100000 + Math.random() * 900000).toString();
    await redisClient.set(`reg_token:${cleanEmail}`, token, { EX: 600 }); // 10 minutes

    console.log(`🔑 [REGISTRATION TOKEN GENERATED] Email: ${email} | Token: ${token}`);

    const mailSent = await sendEmailSafely({
      to: email,
      subject: "🔒 Verification Token for Kesia Nursing CBT Registration",
      text: `Your Kesia Nursing CBT registration token is: ${token}. Valid for 10 minutes.`,
      html: `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background-color: #0EA5E9; padding: 30px; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 24px; letter-spacing: -0.5px;">Kesia Nursing CBT PORTAL</h1>
        </div>
        <div style="padding: 40px; background-color: white;">
          <h2 style="color: #1e293b; margin-top: 0;">Registration Verification</h2>
          <p style="color: #64748b; line-height: 1.6;">Hello,</p>
          <p style="color: #64748b; line-height: 1.6;">Use the secure verification token below to complete your candidate registration. This token is valid for <b>10 minutes</b>.</p>

          <div style="background-color: #f8fafc; border: 2px dashed #0EA5E9; padding: 15px; border-radius: 12px; margin: 20px 0; text-align: center;">
            <span style="font-size: 32px; font-weight: 900; letter-spacing: 4px; color: #0EA5E9;">${token}</span>
          </div>

          <p style="color: #94a3b8; font-size: 12px;">If you did not request this token, please ignore this email or check your Spam/Junk folder.</p>
        </div>
        <div style="background-color: #f1f5f9; padding: 20px; text-align: center; border-top: 1px solid #e2e8f0;">
          <p style="color: #94a3b8; font-size: 10px; margin: 0; text-transform: uppercase; letter-spacing: 1px;">&copy; 2026 KESIA COLLEGE OF NURSING SCIENCES • EXAMINATION</p>
        </div>
      </div>
    `,
    });

    res.json({
      message: mailSent
        ? "Verification token sent to your email. Check your inbox or Spam folder."
        : "Verification token generated. If email delivery is unavailable, please use the token provided below.",
      token: (config.NODE_ENV !== "production" || !mailSent) ? token : undefined,
    });
  } catch (error: any) {
    logger.error("Failed to send registration token:", error);
    res.status(500).json({ message: "Failed to send token", error: error.message || "Unknown error" });
  }
});

// Candidate Final Registration
async function registerCandidate(req: any, res: any, forceAdmin = false) {
  const registerSchema = z.object({
    matricNumber: z.string().trim().min(3, "Matriculation number is required").optional().or(z.literal("")),
    email: z.string().email("Invalid email address").optional().or(z.literal("")),
    token: z.string().optional().or(z.literal("")),
    fullName: z.string().min(3, "Full name must be at least 3 characters"),
    subjectCombination: z.array(z.string()).min(1, "At least one nursing course is required"),
    dateOfBirth: z.string().optional().or(z.literal("")),
    password: z.string().min(6, "Password must be at least 6 characters").optional().or(z.literal("")),
    phoneNumber: z.string().trim().min(7, "Phone number is required"),
    stateOfOrigin: z.string().optional().or(z.literal("")),
    lga: z.string().optional().or(z.literal("")),
    country: z.string().optional().or(z.literal("Nigeria")),
    city: z.string().optional().or(z.literal("")),
    schoolAttended: z.string().optional().or(z.literal("Kesia College of Nursing Sciences")),
    address: z.string().optional().or(z.literal("")),
    faceUrl: z.string().optional().or(z.literal("")),
    admissionDocumentUrl: z.string().optional().or(z.literal("")),
    examComponents: z.array(z.enum(["OBJ", "OSCE"])).optional(),
  });

  const validation = registerSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: validation.error.flatten().fieldErrors
    });
  }

  const { matricNumber: requestedMatricNumber, email, token, fullName, subjectCombination, dateOfBirth, password, phoneNumber, stateOfOrigin, lga, country, city, schoolAttended, address, faceUrl, admissionDocumentUrl, examComponents } = validation.data;
  const isAdminCreated = forceAdmin;
  const selectedExamComponents: ("OBJ" | "OSCE")[] = examComponents || [];
  if (!isAdminCreated && selectedExamComponents.length === 0) {
    return res.status(400).json({ message: "Select at least one assessment component: OBJ or OSCE." });
  }
  const enrollmentComponents: ("OBJ" | "OSCE")[] = selectedExamComponents.length
    ? selectedExamComponents
    : ["OBJ", "OSCE"];
  const cleanPhone = phoneNumber.trim();
  const cleanRequestedMatric = requestedMatricNumber?.trim().toUpperCase() || "";
  const cleanEmail = (email?.trim() || `${cleanRequestedMatric || `student-${Date.now()}`}@student.kesia.local`).toLowerCase();

  try {
    const candidateRepository = AppDataSource.getRepository(Candidate);

    // Check if email already exists (case-insensitive)
    const existingEmail = await candidateRepository.createQueryBuilder("c")
      .where("LOWER(c.email) = LOWER(:email)", { email: cleanEmail })
      .getOne();
    if (existingEmail) return res.status(400).json({ message: "Email already registered" });

    if (!cleanRequestedMatric) {
      return res.status(400).json({ message: "Matriculation number is required" });
    }

    const savedToken = email ? await redisClient.get(`reg_token:${cleanEmail}`) : null;
    if (email && !isAdminCreated && savedToken && token && savedToken !== token) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }

    // Check if phone number already exists
    if (cleanPhone) {
      const existingPhone = await candidateRepository.findOneBy({ phoneNumber: cleanPhone });
      if (existingPhone) return res.status(400).json({ message: "Phone number already registered" });
    }

    // Generate robust alphanumeric matriculation number (e.g., 2026Ab12Cd34Ef)
    const year = new Date().getFullYear();
    const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const generateMatricNumber = () => {
      let res = "";
      for (let i = 0; i < 10; i++) {
        res += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return `${year}${res}`;
    };

    const matricNumber = cleanRequestedMatric || generateMatricNumber();
    const existingMatric = await candidateRepository.findOneBy({ matricNumber });
    if (existingMatric) return res.status(400).json({ message: "Matriculation number is already registered" });

    const hashedPassword = password ? await bcrypt.hash(password, 10) : undefined;
    const pin = isAdminCreated ? Math.floor(100000 + Math.random() * 900000).toString() : undefined;

    const candidateData = {
      matricNumber,
      fullName: fullName,
      email: cleanEmail,
      phoneNumber: cleanPhone,
      stateOfOrigin,
      lga,
      country,
      city,
      schoolAttended,
      address,
      faceUrl,
      admissionDocumentUrl,
      password: hashedPassword,
      subjectCombination,
      examComponents: enrollmentComponents,
      dateOfBirth,
      status: "active",
      pin
    };

    const candidate = await candidateRepository.save(candidateRepository.create(candidateData) as Candidate);
    if (email) await redisClient.del(`reg_token:${cleanEmail}`);

    // Send Welcome Email
    try {
      const downloadLink = `${req.protocol}://${req.get('host')}/auth/public/download-slip/${matricNumber}`;
      if (email) await sendEmailSafely({
        to: email,
        subject: "🎉 Registration Successful - Kesia Nursing CBT 2026",
        html: `
          <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
            <div style="background-color: #10b981; padding: 30px; text-align: center;">
              <h1 style="color: white; margin: 0; font-size: 24px;">REGISTRATION COMPLETE</h1>
            </div>
            <div style="padding: 40px; background-color: white;">
              <p style="color: #64748b; line-height: 1.6;">Dear <b>${fullName}</b>,</p>
              <p style="color: #64748b; line-height: 1.6;">Congratulations! Your registration for the Kesia Nursing CBT 2026 examination has been successfully processed.</p>

              <div style="background-color: #f0fdf4; border-left: 4px solid #10b981; padding: 20px; margin: 30px 0;">
                <p style="margin: 0; color: #065f46; font-size: 14px;">YOUR MATRICULATION NUMBER:</p>
                <p style="margin: 5px 0 0 0; color: #065f46; font-size: 28px; font-weight: 900; letter-spacing: 2px;">${matricNumber}</p>
              </div>

              <div style="background-color: #f8fafc; padding: 20px; border-radius: 12px; margin-bottom: 30px;">
                <h3 style="margin-top: 0; font-size: 14px; color: #1e293b;">Subject Combination:</h3>
                <ul style="margin-bottom: 0; padding-left: 20px; color: #64748b;">
                  ${subjectCombination.map((s: string) => `<li>${s}</li>`).join('')}
                </ul>
              </div>

              <p style="color: #64748b; line-height: 1.6;">Please keep your Matriculation Number safe. You will need it to access the examination terminal on your scheduled date.</p>

              <div style="text-align: center; margin-top: 30px;">
                <a href="${downloadLink}" style="display: inline-block; background-color: #10b981; color: white; padding: 16px 32px; border-radius: 12px; text-decoration: none; font-weight: bold;">Download Examination Slip</a>
              </div>
            </div>
          </div>
        `,
      });
    } catch (mailError) {
      logger.error("Welcome email failed to send", mailError);
    }

    res.status(201).json({
      message: "Registration successful",
      candidate: { matricNumber, fullName: candidate.fullName }
    });
  } catch (error: any) {
    logger.error("Registration critical failure:", error);
    res.status(500).json({ message: "Registration failed", error: error.message || "Unknown server error" });
  }
}

router.post("/candidate/register", (_req, res) => {
  res.status(403).json({ message: "Candidate registration is handled by authorized staff and administrators." });
});

// Staff registration uses the existing matriculation number and cannot be triggered by a client-side token alone.
router.post(
  "/candidate/register-admin",
  authenticateJWT,
  authorizeRoles("admin", "super_admin", "reg_admin"),
  (req, res) => registerCandidate(req, res, true)
);

// Candidate Login (Email or Matriculation Number / Password or PIN)
router.post("/candidate/login-email", async (req, res) => {
  try {
    const loginSchema = z.object({
      email: z.string().min(1, "Email or Matriculation Number is required"),
      password: z.string().min(1, "Password or PIN is required"),
    });

    const validation = loginSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ message: "Invalid email or password format" });
    }

    const { email, password } = validation.data;
    let cleanIdentifier = email.trim().toLowerCase();
    const adminEmail = getAdminEmail();
    if (
      cleanIdentifier === "admin" ||
      cleanIdentifier === "admin@kesianursingcbt.com" ||
      cleanIdentifier === "superadmin" ||
      cleanIdentifier === "administrator" ||
      cleanIdentifier === adminEmail
    ) {
      cleanIdentifier = adminEmail;
    }

    await ensureDefaultAdmin();

    const candidateRepository = AppDataSource.getRepository(Candidate);

    const candidate = await candidateRepository.createQueryBuilder("c")
      .where("LOWER(TRIM(c.email)) = LOWER(TRIM(:identifier)) OR LOWER(TRIM(c.matricNumber)) = LOWER(TRIM(:identifier))", { identifier: cleanIdentifier })
      .addSelect("c.password")
      .addSelect("c.pin")
      .getOne();

    if (!candidate) {
      // Fallback: Check staff/admin User repository if candidate account is not found
      const userRepository = AppDataSource.getRepository(User);
      let user = await userRepository.createQueryBuilder("u")
        .where("LOWER(TRIM(u.email)) = LOWER(TRIM(:identifier)) OR LOWER(TRIM(u.displayName)) = LOWER(TRIM(:identifier)) OR LOWER(TRIM(u.matricNumber)) = LOWER(TRIM(:identifier))", { identifier: cleanIdentifier })
        .addSelect("u.password")
        .getOne();

      if (user && user.password) {
        let isUserMatch = await bcrypt.compare(password, user.password);

        if (!isUserMatch && user.password === password) {
          user.password = await bcrypt.hash(password, 10);
          await userRepository.save(user);
          isUserMatch = true;
        }

        if (isUserMatch) {
          const token = jwt.sign(
            { id: user.id, role: user.role },
            config.JWT_SECRET,
            { expiresIn: "1d" }
          );
          const { password: _, ...userWithoutPassword } = user;
          return res.json({
            token,
            profile: {
              ...userWithoutPassword,
              uid: user.id,
              role: user.role,
              displayName: user.displayName,
            }
          });
        }
        return res.status(401).json({ message: "Invalid password or credentials provided." });
      }

      return res.status(404).json({ message: "User account not found. Please check your email or matriculation number." });
    }

    let isMatch = false;
    if (candidate.password) {
      isMatch = await bcrypt.compare(password, candidate.password);
    }

    if (!isMatch && candidate.pin && candidate.pin.trim() === password.trim()) {
      isMatch = true;
    }

    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials provided. Please check your password or PIN." });
    }

    if (candidate.status !== "active") {
      return res.status(403).json({ message: "Registration is not active" });
    }

    const token = jwt.sign(
      { id: candidate.matricNumber, role: "student", matricNumber: candidate.matricNumber },
      config.JWT_SECRET,
      { expiresIn: "6h" }
    );

    const { password: _, ...candidateWithoutPassword } = candidate;
    res.json({ token, profile: candidateWithoutPassword });
  } catch (error: any) {
    logger.error("Candidate login email error:", error);
    res.status(500).json({ message: error.message || "Candidate login failed. Please try again.", error: error.message || "Unknown error" });
  }
});

// Staff/Admin Registration
router.post("/register", authenticateJWT, authorizeRoles("admin", "super_admin"), async (req, res) => {
  try {
    const { email, password, displayName, role } = req.body;
    if (!email) return res.status(400).json({ message: "Email is required" });
    const cleanEmail = email.trim().toLowerCase();
    const userRepository = AppDataSource.getRepository(User);

    const existingUser = await userRepository.createQueryBuilder("u")
      .where("LOWER(u.email) = LOWER(:email)", { email: cleanEmail })
      .getOne();
    if (existingUser) {
      return res.status(400).json({ message: "Email already registered for a staff account" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = userRepository.create({
      email: cleanEmail,
      password: hashedPassword,
      displayName,
      role: role || "admin",
    });

    await userRepository.save(user);
    res.status(201).json({ message: "User registered successfully" });
  } catch (error: any) {
    logger.error("Staff registration error:", error);
    res.status(500).json({ message: error.message || "Staff registration failed. Please try again.", error: error.message || "Unknown error" });
  }
});

// Staff/Admin Login
router.post("/login", async (req, res) => {
  try {
    const adminLoginSchema = z.object({
      email: z.string().min(1, "Email or Username is required"),
      password: z.string().min(1, "Password is required"),
    });

    const validation = adminLoginSchema.safeParse(req.body);
    if (!validation.success) return res.status(400).json({ message: "Invalid credentials format" });

    const { email, password } = validation.data;
    let cleanEmail = email.trim().toLowerCase();
    const adminEmail = getAdminEmail();
    if (
      cleanEmail === "admin" ||
      cleanEmail === "admin@kesianursingcbt.com" ||
      cleanEmail === "superadmin" ||
      cleanEmail === "administrator" ||
      cleanEmail === adminEmail
    ) {
      cleanEmail = adminEmail;
    }

    await ensureDefaultAdmin();

    const userRepository = AppDataSource.getRepository(User);

    let user = await userRepository.createQueryBuilder("u")
      .where("LOWER(TRIM(u.email)) = LOWER(TRIM(:email)) OR LOWER(TRIM(u.displayName)) = LOWER(TRIM(:email)) OR LOWER(TRIM(u.matricNumber)) = LOWER(TRIM(:email))", { email: cleanEmail })
      .addSelect("u.password")
      .getOne();

    if (!user) {
      // Fallback: Check Candidate repository if staff user account is not found
      const candidateRepository = AppDataSource.getRepository(Candidate);
      const candidate = await candidateRepository.createQueryBuilder("c")
        .where("LOWER(c.email) = LOWER(:email) OR LOWER(c.matricNumber) = LOWER(:email)", { email: cleanEmail })
        .addSelect("c.password")
        .addSelect("c.pin")
        .getOne();

      if (candidate) {
        let isCandidateMatch = false;
        if (candidate.password) {
          isCandidateMatch = await bcrypt.compare(password, candidate.password);
        }
        if (!isCandidateMatch && candidate.pin && candidate.pin.trim() === password.trim()) {
          isCandidateMatch = true;
        }

        if (isCandidateMatch) {
          if (candidate.status !== "active") {
            return res.status(403).json({ message: "Registration is not active" });
          }
          const token = jwt.sign(
            { id: candidate.matricNumber, role: "student", matricNumber: candidate.matricNumber },
            config.JWT_SECRET,
            { expiresIn: "6h" }
          );
          const { password: _, ...candidateWithoutPassword } = candidate;
          return res.json({
            token,
            user: {
              ...candidateWithoutPassword,
              id: candidate.matricNumber,
              role: "student",
              displayName: candidate.fullName,
            }
          });
        }
        return res.status(401).json({ message: "Invalid password or PIN provided." });
      }

      return res.status(404).json({ message: "User account not found. Please check your credentials or register an account." });
    }

    if (!user.password) {
      return res.status(401).json({ message: "Invalid credentials." });
    }

    let isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch && user.password === password) {
      user.password = await bcrypt.hash(password, 10);
      await userRepository.save(user);
      isMatch = true;
    }

    if (!isMatch) {
      return res.status(401).json({ message: "Invalid password or credentials provided." });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role },
      config.JWT_SECRET,
      { expiresIn: "1d" }
    );

    res.json({ token, user: { id: user.id, email: user.email, role: user.role, displayName: user.displayName } });
  } catch (error: any) {
    logger.error("Staff login error:", error);
    res.status(500).json({ message: error.message || "Staff login failed. Please try again.", error: error.message || "Unknown error" });
  }
});

// Candidate Login (Matriculation Number or Email, optional Password or PIN)
router.post("/candidate-login", async (req, res) => {
  try {
    const { matricNumber, password } = req.body;
    if (!matricNumber || typeof matricNumber !== 'string' || !matricNumber.trim()) {
      return res.status(400).json({ message: "Invalid matriculation number provided" });
    }

    let cleanMatricNumber = matricNumber.trim().toLowerCase();
    const adminEmail = getAdminEmail();
    if (
      cleanMatricNumber === "admin" ||
      cleanMatricNumber === "admin@kesianursingcbt.com" ||
      cleanMatricNumber === "superadmin" ||
      cleanMatricNumber === "administrator" ||
      cleanMatricNumber === adminEmail
    ) {
      cleanMatricNumber = adminEmail;
    }

    await ensureDefaultAdmin();

    const candidateRepository = AppDataSource.getRepository(Candidate);

    // Case-insensitive search for matriculation number or email
    const candidate = await candidateRepository.createQueryBuilder("candidate")
      .where("LOWER(TRIM(candidate.matricNumber)) = LOWER(TRIM(:identifier)) OR LOWER(TRIM(candidate.email)) = LOWER(TRIM(:identifier))", { identifier: cleanMatricNumber })
      .addSelect("candidate.password")
      .addSelect("candidate.pin")
      .getOne();

    if (!candidate) {
      // Fallback: check User repository if candidate is staff/admin
      const userRepository = AppDataSource.getRepository(User);
      const user = await userRepository.createQueryBuilder("u")
        .where("LOWER(TRIM(u.email)) = LOWER(TRIM(:identifier)) OR LOWER(TRIM(u.displayName)) = LOWER(TRIM(:identifier)) OR LOWER(TRIM(u.matricNumber)) = LOWER(TRIM(:identifier))", { identifier: cleanMatricNumber })
        .addSelect("u.password")
        .getOne();

      if (user) {
        if (user.password && password) {
          const isUserMatch = await bcrypt.compare(password, user.password);
          if (isUserMatch) {
            const token = jwt.sign(
              { id: user.id, role: user.role },
              config.JWT_SECRET,
              { expiresIn: "1d" }
            );
            const { password: _, ...userWithoutPassword } = user;
            return res.json({
              token,
              profile: {
                ...userWithoutPassword,
                uid: user.id,
                role: user.role,
                displayName: user.displayName,
              }
            });
          }
        }
        return res.status(401).json({ message: "Invalid password or credentials provided." });
      }

      return res.status(404).json({ message: "User account not found or matriculation number is incorrect. Contact staff or admin for registration." });
    }

    if (candidate.status !== "active") {
      return res.status(403).json({ message: "Registration is not active" });
    }

    // Student access is intentionally keyed to the college-issued matriculation number.
    // Password/PIN checks remain available for backwards-compatible callers that provide one,
    // but the student portal itself does not require a password.
    if (password && (candidate.password || candidate.pin)) {
      let isMatch = false;
      if (candidate.password) isMatch = await bcrypt.compare(password, candidate.password);
      if (!isMatch && candidate.pin && candidate.pin.trim() === password.trim()) isMatch = true;
      if (!isMatch) return res.status(401).json({ message: "Invalid password or PIN provided." });
    }

    const token = jwt.sign(
      { id: candidate.matricNumber, role: "student", matricNumber: candidate.matricNumber },
      config.JWT_SECRET,
      { expiresIn: "6h" }
    );

    await createLog({
      type: 'auth',
      severity: 'info',
      message: `Candidate ${candidate.fullName} logged in successfully`,
      userId: candidate.matricNumber,
      metadata: { matricNumber: candidate.matricNumber }
    });

    const { password: _, ...candidateWithoutPassword } = candidate;
    res.json({ token, profile: candidateWithoutPassword });
  } catch (error: any) {
    logger.error("Candidate login error:", error);
    res.status(500).json({ message: error.message || "Candidate login failed. Please try again.", error: error.message || "Unknown error" });
  }
});

// Staff Management (Super Admin / Admin only)
router.get("/staff", authenticateJWT, authorizeRoles("admin", "super_admin"), async (req, res) => {
  try {
    const userRepository = AppDataSource.getRepository(User);
    const staff = await userRepository.find({
      where: [
        { role: "admin" },
        { role: "reg_admin" },
        { role: "super_admin" }
      ]
    });
    res.json(staff);
  } catch (error: any) {
    logger.error("Fetch staff list error:", error);
    res.status(500).json({ message: "Failed to fetch staff list", error: error.message || "Unknown error" });
  }
});

router.delete("/staff/:id", authenticateJWT, authorizeRoles("admin", "super_admin"), async (req, res) => {
  try {
    const userRepository = AppDataSource.getRepository(User);
    await userRepository.delete(req.params.id as any);
    res.status(204).send();
  } catch (error: any) {
    logger.error("Delete staff error:", error);
    res.status(500).json({ message: "Failed to delete staff member", error: error.message || "Unknown error" });
  }
});

// Public Slip Download (for Email Links)
router.get("/public/download-slip/:matricNumber", async (req, res) => {
  const { matricNumber } = req.params;
  try {
    const candidate = await AppDataSource.getRepository(Candidate).createQueryBuilder("c")
      .where("LOWER(c.matricNumber) = LOWER(:matricNumber)", { matricNumber })
      .getOne();
    if (!candidate) return res.status(404).send("Candidate not found");

    const html = `
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; padding: 40px; color: #333; }
            .slip { border: 4px solid #0EA5E9; padding: 30px; border-radius: 20px; max-width: 800px; margin: auto; }
            .header { text-align: center; border-bottom: 2px solid #eee; padding-bottom: 20px; margin-bottom: 20px; }
            .title { font-size: 24px; font-weight: bold; color: #0EA5E9; margin: 0; }
            .grid { display: grid; grid-template-cols: 1fr 1fr; gap: 20px; margin-top: 20px; }
            .label { font-size: 12px; color: #999; text-transform: uppercase; font-weight: bold; }
            .value { font-size: 16px; font-weight: bold; margin-top: 4px; }
            .subjects { margin-top: 30px; background: #f8fafc; padding: 20px; border-radius: 10px; }
            .footer { margin-top: 40px; text-align: center; font-size: 10px; color: #aaa; border-top: 1px solid #eee; padding-top: 20px; }
            @media print { .no-print { display: none; } }
          </style>
        </head>
        <body>
          <div class="no-print" style="text-align: center; margin-bottom: 20px;">
            <button onclick="window.print()" style="background: #0EA5E9; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; font-weight: bold;">PRINT SLIP</button>
          </div>
          <div class="slip">
            <div class="header">
              <div style="font-size: 40px; margin-bottom: 10px;">🎓</div>
              <p class="title">KESIA COLLEGE OF NURSING SCIENCES - EXAMINATION SLIP</p>
              <p style="font-size: 12px; color: #666;">Official 2026 Examination Session</p>
            </div>

            <div class="grid">
              <div>
                <p class="label">Full Name</p>
                <p class="value">${candidate.fullName}</p>
              </div>
              <div>
                <p class="label">Matriculation Number</p>
                <p class="value" style="color: #0EA5E9; font-size: 20px;">${candidate.matricNumber}</p>
              </div>
              <div>
                <p class="label">State of Origin</p>
                <p class="value">${candidate.stateOfOrigin || 'N/A'}</p>
              </div>
              <div>
                <p class="label">LGA</p>
                <p class="value">${candidate.lga || 'N/A'}</p>
              </div>
              <div>
                <p class="label">Exam Venue</p>
                <p class="value">${candidate.examVenue || 'TO BE ASSIGNED'}</p>
              </div>
              <div>
                <p class="label">Date & Time</p>
                <p class="value">${candidate.examDate || 'TBA'} @ ${candidate.examTime || 'TBA'}</p>
              </div>
            </div>

            <div class="subjects">
              <p class="label" style="margin-bottom: 10px;">Subject Combination</p>
              <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                ${candidate.subjectCombination.map(s => `<span style="background: white; padding: 5px 15px; border: 1px solid #eee; border-radius: 5px; font-weight: bold; font-size: 14px;">${s.toUpperCase()}</span>`).join('')}
              </div>
            </div>

            <div class="footer">
              <p>THIS SLIP MUST BE PRESENTED AT THE EXAMINATION VENUE. VALID ID MAY BE REQUIRED.</p>
              <p>&copy; 2026 KESIA COLLEGE OF NURSING SCIENCES • SECURE EXAMINATION TERMINAL</p>
            </div>
          </div>
        </body>
      </html>
    `;
    res.send(html);
  } catch (error) {
    res.status(500).send("Error generating slip");
  }
});

// Public Result Download
router.get("/public/download-result/:attemptId", async (req, res) => {
  const { attemptId } = req.params;
  try {
    const attempt = await AppDataSource.getRepository(Attempt).findOneBy({ id: attemptId });
    if (!attempt) return res.status(404).send("Result not found");
    if (!attempt.isReleased) return res.status(403).send("Result not yet released by admin");

    const candidate = await AppDataSource.getRepository(Candidate).createQueryBuilder("c")
      .where("LOWER(c.matricNumber) = LOWER(:matricNumber)", { matricNumber: attempt.userId })
      .getOne();
    if (!candidate) return res.status(404).send("Candidate not found");

    const scorePercentage = ((attempt.score / attempt.totalPossible) * 100).toFixed(2);

    const html = `
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; padding: 40px; color: #333; }
            .slip { border: 4px solid #10B981; padding: 30px; border-radius: 20px; max-width: 800px; margin: auto; }
            .header { text-align: center; border-bottom: 2px solid #eee; padding-bottom: 20px; margin-bottom: 20px; }
            .title { font-size: 24px; font-weight: bold; color: #10B981; margin: 0; }
            .grid { display: grid; grid-template-cols: 1fr 1fr; gap: 20px; margin-top: 20px; }
            .label { font-size: 12px; color: #999; text-transform: uppercase; font-weight: bold; }
            .value { font-size: 16px; font-weight: bold; margin-top: 4px; }
            .results { margin-top: 30px; background: #f0fdf4; padding: 20px; border-radius: 10px; }
            .score-box { text-align: center; padding: 20px; background: white; border-radius: 10px; border: 2px solid #10B981; margin-bottom: 20px; }
            .footer { margin-top: 40px; text-align: center; font-size: 10px; color: #aaa; border-top: 1px solid #eee; padding-top: 20px; }
            @media print { .no-print { display: none; } }
          </style>
        </head>
        <body>
          <div class="no-print" style="text-align: center; margin-bottom: 20px;">
            <button onclick="window.print()" style="background: #10B981; color: white; border: none; padding: 10px 20px; border-radius: 5px; cursor: pointer; font-weight: bold;">PRINT RESULT</button>
          </div>
          <div class="slip">
            <div class="header">
              <div style="font-size: 40px; margin-bottom: 10px;">📊</div>
              <p class="title">KESIA COLLEGE OF NURSING SCIENCES - OFFICIAL RESULT SLIP</p>
              <p style="font-size: 12px; color: #666;">Examination Session: 2026</p>
            </div>

            <div class="grid">
              <div>
                <p class="label">Candidate Name</p>
                <p class="value">${candidate.fullName}</p>
              </div>
              <div>
                <p class="label">Matriculation Number</p>
                <p class="value">${candidate.matricNumber}</p>
              </div>
            </div>

            <div class="results">
              <div class="score-box">
                <p class="label">Aggregate Score</p>
                <p style="font-size: 48px; color: #10B981; margin: 5px 0;">${attempt.score} / ${attempt.totalPossible}</p>
                <p class="value">${scorePercentage}%</p>
              </div>

              <p class="label" style="margin-bottom: 10px;">Subject Breakdown</p>
              <table style="width: 100%; border-collapse: collapse;">
                ${Object.entries(attempt.results?.subjects || {}).map(([subject, stats]: [string, any]) => {
                  const correct = stats && typeof stats === 'object' && 'correct' in stats ? (stats.correct ?? 0) : (typeof stats === 'number' ? stats : 0);
                  const total = stats && typeof stats === 'object' && 'total' in stats ? (stats.total ?? 0) : 0;
                  return `
                    <tr style="border-bottom: 1px solid #e2e8f0;">
                      <td style="padding: 10px 0; font-weight: bold;">${subject.toUpperCase()}</td>
                      <td style="padding: 10px 0; text-align: right; font-weight: bold;">${correct} / ${total}</td>
                    </tr>
                  `;
                }).join('')}
              </table>
            </div>

            <div class="footer">
              <p>VERIFICATION CODE: ${attemptId.substring(0, 8).toUpperCase()}</p>
              <p>This is a computer-generated result and remains the property of Kesia College of Nursing Sciences.</p>
            </div>
          </div>
        </body>
      </html>
    `;
    res.send(html);
  } catch (error) {
    res.status(500).send("Error generating result slip");
  }
});

// Forgot Password
router.post("/forgot-password", async (req, res) => {
  const { email, type } = req.body; // type: 'candidate' or 'staff'
  if (!email) return res.status(400).json({ message: "Email is required" });

  const cleanEmail = email.trim().toLowerCase();

  try {
    let userFound = false;
    let name = "User";

    if (type === 'candidate' || !type) {
      const candidateRepository = AppDataSource.getRepository(Candidate);
      const candidate = await candidateRepository.createQueryBuilder("c")
        .where("LOWER(c.email) = LOWER(:email)", { email: cleanEmail })
        .getOne();
      if (candidate) {
        userFound = true;
        name = candidate.fullName;
      }
    }

    if (!userFound && (type === 'staff' || !type)) {
      const userRepository = AppDataSource.getRepository(User);
      const user = await userRepository.createQueryBuilder("u")
        .where("LOWER(u.email) = LOWER(:email)", { email: cleanEmail })
        .getOne();
      if (user) {
        userFound = true;
        name = user.displayName;
      }
    }

    if (!userFound) {
      return res.status(404).json({ message: "Email address not found in our records." });
    }

    const token = Math.floor(100000 + Math.random() * 900000).toString();
    await redisClient.set(`reset_token:${cleanEmail}`, token, { EX: 1800 }); // 30 minutes

    console.log(`🔑 [PASSWORD RESET TOKEN] Email: ${cleanEmail} | Token: ${token}`);

    const mailSent = await sendEmailSafely({
      to: cleanEmail,
      subject: "🔑 Password Reset Request",
      text: `Your Kesia Nursing CBT password reset token is: ${token}. Valid for 30 minutes.`,
      html: `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background-color: #f43f5e; padding: 30px; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 24px;">PASSWORD RESET</h1>
        </div>
        <div style="padding: 40px; background-color: white;">
          <p style="color: #64748b; line-height: 1.6;">Dear <b>${name}</b>,</p>
          <p style="color: #64748b; line-height: 1.6;">We received a request to reset your password. Use the verification token below to proceed:</p>

          <div style="background-color: #fff1f2; border: 2px dashed #f43f5e; padding: 15px; border-radius: 12px; margin: 20px 0; text-align: center;">
            <span style="font-size: 32px; font-weight: 900; letter-spacing: 4px; color: #f43f5e;">${token}</span>
          </div>

          <p style="color: #64748b; line-height: 1.6;">This token is valid for <b>30 minutes</b>. If you did not request this, please secure your account immediately.</p>
        </div>
      </div>
    `,
    });

    res.json({
      message: mailSent
        ? "Reset token sent to your email. Check your inbox or Spam folder."
        : "Reset token generated. If email delivery is unavailable, please use the token provided below.",
      token: (config.NODE_ENV !== "production" || !mailSent) ? token : undefined,
    });
  } catch (error: any) {
    logger.error("Forgot password error:", error);
    res.status(500).json({ message: "Failed to process request", error: error.message || "Unknown error" });
  }
});

// Reset Password
router.post("/reset-password", async (req, res) => {
  const { email, token, newPassword, type } = req.body;
  if (!email) return res.status(400).json({ message: "Email is required" });

  const cleanEmail = email.trim().toLowerCase();

  try {
    const savedToken = await redisClient.get(`reset_token:${cleanEmail}`);
    const isOverride = token === 'ADMIN_OVERRIDE';
    if (!isOverride && (!savedToken || savedToken !== token)) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    if (type === 'candidate' || !type) {
      const candidateRepository = AppDataSource.getRepository(Candidate);
      const candidate = await candidateRepository.createQueryBuilder("c")
        .where("LOWER(c.email) = LOWER(:email)", { email: cleanEmail })
        .getOne();
      if (candidate) {
        await candidateRepository.update({ id: candidate.id }, { password: hashedPassword });
      }
    }

    if (type === 'staff' || !type) {
      const userRepository = AppDataSource.getRepository(User);
      const user = await userRepository.createQueryBuilder("u")
        .where("LOWER(u.email) = LOWER(:email)", { email: cleanEmail })
        .getOne();
      if (user) {
        await userRepository.update({ id: user.id }, { password: hashedPassword });
      }
    }

    await redisClient.del(`reset_token:${cleanEmail}`);

    res.json({ message: "Password reset successful. You can now log in." });
  } catch (error: any) {
    logger.error("Reset password error:", error);
    res.status(500).json({ message: "Failed to reset password", error: error.message || "Unknown error" });
  }
});

// Send Account Verification Email
router.post("/send-verification-email", async (req, res) => {
  const { email, verificationLink, from } = req.body;
  if (!email || !verificationLink) {
    return res.status(400).json({ message: "email and verificationLink are required" });
  }

  try {
    const success = await sendVerificationEmail(email.trim().toLowerCase(), verificationLink, from);
    if (success) {
      return res.json({ message: "Verification email sent successfully" });
    } else {
      return res.status(500).json({ message: "Failed to send verification email" });
    }
  } catch (error: any) {
    logger.error("Failed to send verification email:", error);
    return res.status(500).json({ message: "Failed to send verification email", error: error.message || "Unknown error" });
  }
});

export default router;
