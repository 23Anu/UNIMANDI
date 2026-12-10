import { query } from "../../config/pg.js";
import { isUuid, toDeterministicUuid } from "../../utils/uuid.js";

export const mapUserRow = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    campusId: row.campus_id,
    externalId: row.external_id,
    googleId: row.google_id,
    passwordHash: row.password_hash || null,
    name: row.name,
    email: row.email,
    phone: row.phone || "",
    college: row.college || "",
    branch: row.branch || "",
    year: row.year || "",
    semester: row.semester || "",
    rollNo: row.roll_no || "",
    bio: row.bio || "",
    addressType: row.address_type || "Campus Hostel / Dorm",
    roomNo: row.room_no || "",
    buildingName: row.building_name || "",
    streetArea: row.street_area || "",
    landmark: row.landmark || "",
    city: row.city || "",
    state: row.state || "",
    pincode: row.pincode || "",
    pickupLocation: row.pickup_location || "",
    fullAddress: row.full_address || "",
    hostel: row.hostel || "",
    role: row.role || "student",
    isVerified: Boolean(row.is_verified),
    isEmailVerified: Boolean(row.is_email_verified),
    isPhoneVerified: Boolean(row.is_phone_verified),
    isAddressVerified: Boolean(row.is_address_verified),
    isProfileComplete: Boolean(row.is_profile_complete),
    avatar: row.avatar || "",
    trustScore: Number(row.trust_score ?? 5),
    dealsCount: Number(row.deals_count ?? 0),
    tokenVersion: Number(row.token_version ?? 0),
    isBanned: Boolean(row.is_banned),
    bannedReason: row.banned_reason || "",
    bannedAt: row.banned_at instanceof Date ? row.banned_at.toISOString() : row.banned_at || null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  };
};

const resolveDefaultCampusId = async () => {
  const slug = process.env.DEFAULT_CAMPUS_SLUG || "nit-pune";
  const res = await query(
    `INSERT INTO campuses (id, slug, name)
     VALUES ($1, $2, $3)
     ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug
     RETURNING id`,
    [toDeterministicUuid("campus", slug), slug, "National Institute of Technology, Pune"]
  );
  return res.rows[0].id;
};

export const userRepo = {
  async findById(id) {
    if (!id) return null;
    const res = isUuid(id)
      ? await query("SELECT * FROM users WHERE id = $1 LIMIT 1", [id])
      : await query("SELECT * FROM users WHERE external_id = $1 LIMIT 1", [id]);
    return mapUserRow(res.rows[0]);
  },

  async findByEmail(email) {
    if (!email) return null;
    const res = await query("SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1", [email]);
    return mapUserRow(res.rows[0]);
  },

  async findMerchant() {
    const res = await query(
      "SELECT * FROM users WHERE role = 'merchant' OR external_id = 'user_kampus_store' LIMIT 1"
    );
    return mapUserRow(res.rows[0]);
  },

  async listAll() {
    const res = await query("SELECT * FROM users ORDER BY created_at DESC");
    return res.rows.map(mapUserRow);
  },

  async create(userData) {
    const campusId = userData.campusId && isUuid(userData.campusId)
      ? userData.campusId
      : await resolveDefaultCampusId();
    const id = userData.id && isUuid(userData.id)
      ? userData.id
      : userData.id
        ? toDeterministicUuid("user", userData.id)
        : undefined;

    const res = await query(
      `INSERT INTO users (
        id, campus_id, external_id, google_id, name, email, phone, college, branch, year,
        semester, roll_no, bio, address_type, room_no, building_name, street_area, landmark,
        city, state, pincode, pickup_location, full_address, hostel, role, is_verified,
        is_email_verified, is_phone_verified, is_address_verified, is_profile_complete,
        avatar, trust_score, deals_count
      ) VALUES (
        COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26,
        $27, $28, $29, $30, $31, $32, $33
      ) RETURNING *`,
      [
        id || null,
        campusId,
        userData.externalId || (userData.id && !isUuid(userData.id) ? userData.id : null),
        userData.googleId || null,
        userData.name,
        userData.email || null,
        userData.phone || "",
        userData.college || "",
        userData.branch || "",
        userData.year || "",
        userData.semester || "",
        userData.rollNo || "",
        userData.bio || "",
        userData.addressType || "Campus Hostel / Dorm",
        userData.roomNo || "",
        userData.buildingName || "",
        userData.streetArea || "",
        userData.landmark || "",
        userData.city || "",
        userData.state || "",
        userData.pincode || "",
        userData.pickupLocation || "",
        userData.fullAddress || "",
        userData.hostel || "",
        userData.role || "student",
        Boolean(userData.isVerified),
        Boolean(userData.isEmailVerified),
        Boolean(userData.isPhoneVerified),
        Boolean(userData.isAddressVerified),
        Boolean(userData.isProfileComplete),
        userData.avatar || "",
        Number(userData.trustScore ?? 5),
        Number(userData.dealsCount ?? 0),
      ]
    );
    return mapUserRow(res.rows[0]);
  },

  async updateById(id, updates) {
    const columnMap = {
      googleId: "google_id",
      passwordHash: "password_hash",
      name: "name",
      phone: "phone",
      college: "college",
      branch: "branch",
      year: "year",
      semester: "semester",
      rollNo: "roll_no",
      bio: "bio",
      addressType: "address_type",
      roomNo: "room_no",
      buildingName: "building_name",
      streetArea: "street_area",
      landmark: "landmark",
      city: "city",
      state: "state",
      pincode: "pincode",
      pickupLocation: "pickup_location",
      fullAddress: "full_address",
      hostel: "hostel",
      isVerified: "is_verified",
      isEmailVerified: "is_email_verified",
      isPhoneVerified: "is_phone_verified",
      isAddressVerified: "is_address_verified",
      isProfileComplete: "is_profile_complete",
      avatar: "avatar",
      tokenVersion: "token_version",
      isBanned: "is_banned",
      bannedReason: "banned_reason",
      bannedAt: "banned_at",
    };

    const setClauses = [];
    const values = [];
    let idx = 1;

    for (const [key, col] of Object.entries(columnMap)) {
      if (updates[key] !== undefined) {
        setClauses.push(`${col} = $${idx++}`);
        values.push(updates[key]);
      }
    }

    if (setClauses.length === 0) {
      return this.findById(id);
    }

    values.push(id);
    const whereClause = isUuid(id) ? `id = $${idx}` : `external_id = $${idx}`;
    const res = await query(
      `UPDATE users SET ${setClauses.join(", ")} WHERE ${whereClause} RETURNING *`,
      values
    );
    return mapUserRow(res.rows[0]);
  },

  async hasLockedDealBetween(userA, userB) {
    if (!userA || !userB || userA === userB) return false;
    const res = await query(
      `SELECT 1
       FROM deals d
       WHERE d.buyer_confirmed = TRUE
         AND d.seller_confirmed = TRUE
         AND ((d.buyer_id = $1 AND d.seller_id = $2) OR (d.buyer_id = $2 AND d.seller_id = $1))
       LIMIT 1`,
      [userA, userB]
    );
    return res.rowCount > 0;
  },

  async deleteAccountAndData(userId) {
    const res = await query(
      `DELETE FROM users WHERE ${isUuid(userId) ? "id = $1" : "external_id = $1"} RETURNING id`,
      [userId]
    );
    return res.rowCount > 0;
  },
};
