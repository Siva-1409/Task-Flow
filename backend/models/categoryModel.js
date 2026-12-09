import { query } from '../config/database.js';

export async function listUserCategories(userId) {
  const rows = await query(
    `SELECT
       c.id,
       c.user_id AS userId,
       c.category_name AS categoryName,
       c.color,
       c.created_at AS createdAt,
       COUNT(t.id) AS taskCount,
       SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) AS completedCount
     FROM categories c
     LEFT JOIN tasks t ON t.category_id = c.id AND t.user_id = c.user_id
     WHERE c.user_id = ?
     GROUP BY c.id, c.user_id, c.category_name, c.color, c.created_at
     ORDER BY c.category_name ASC`,
    [userId],
  );

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    categoryName: r.categoryName,
    color: r.color,
    createdAt: r.createdAt,
    taskCount: Number(r.taskCount) || 0,
    completedCount: Number(r.completedCount) || 0,
  }));
}

export async function findCategoryByIdForUser(userId, categoryId) {
  const rows = await query(
    `SELECT id, user_id AS userId, category_name AS categoryName, color, created_at AS createdAt
     FROM categories
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [categoryId, userId],
  );
  return rows[0] || null;
}

export async function createCategoryForUser(userId, categoryName, color) {
  try {
    const result = await query(
      `INSERT INTO categories (user_id, category_name, color)
       VALUES (?, ?, ?)`,
      [userId, categoryName, color],
    );
    return await findCategoryByIdForUser(userId, result.insertId);
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      throw new Error('DUPLICATE_CATEGORY', { cause: error });
    }
    throw error;
  }
}

export async function updateCategoryForUser(userId, categoryId, { categoryName, color }) {
  try {
    const result = await query(
      `UPDATE categories
       SET category_name = ?, color = ?
       WHERE id = ? AND user_id = ?`,
      [categoryName, color, categoryId, userId],
    );
    if (result.affectedRows === 0) return null;
    return await findCategoryByIdForUser(userId, categoryId);
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      throw new Error('DUPLICATE_CATEGORY', { cause: error });
    }
    throw error;
  }
}

export async function deleteCategoryForUser(userId, categoryId) {
  const result = await query(
    'DELETE FROM categories WHERE id = ? AND user_id = ?',
    [categoryId, userId],
  );
  return result.affectedRows > 0;
}
