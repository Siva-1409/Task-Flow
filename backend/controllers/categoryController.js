import { getSafeErrorResponse } from '../config/database.js';
import {
  createCategoryForUser,
  deleteCategoryForUser,
  listUserCategories,
  updateCategoryForUser,
} from '../models/categoryModel.js';
import {
  cleanText,
  isValidHexColor,
  parsePositiveInt,
} from '../utils/validation.js';

export async function getCategories(req, res) {
  try {
    const categories = await listUserCategories(req.user.id);
    res.json({ success: true, categories });
  } catch (error) {
    console.error('Get categories error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to load categories.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function createCategory(req, res) {
  try {
    const categoryName = cleanText(
      req.body?.category_name ?? req.body?.categoryName,
      80,
    );
    const color = cleanText(req.body?.color ?? '#4F46E5', 7);

    if (!categoryName) {
      res.status(400).json({ success: false, error: 'Category name is required.' });
      return;
    }

    if (!isValidHexColor(color)) {
      res.status(400).json({
        success: false,
        error: 'Category colour must be a valid hex colour (for example #4F46E5).',
      });
      return;
    }

    const category = await createCategoryForUser(req.user.id, categoryName, color);
    res.status(201).json({ success: true, category });
  } catch (error) {
    if (error?.message === 'DUPLICATE_CATEGORY') {
      res.status(409).json({
        success: false,
        error: 'A category with that name already exists.',
      });
      return;
    }
    console.error('Create category error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to create category.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function updateCategory(req, res) {
  try {
    const categoryId = parsePositiveInt(req.params.id);
    if (!categoryId) {
      res.status(400).json({ success: false, error: 'Invalid category ID.' });
      return;
    }

    const categoryName = cleanText(
      req.body?.category_name ?? req.body?.categoryName,
      80,
    );
    const color = cleanText(req.body?.color ?? '#4F46E5', 7);

    if (!categoryName) {
      res.status(400).json({ success: false, error: 'Category name is required.' });
      return;
    }

    if (!isValidHexColor(color)) {
      res.status(400).json({
        success: false,
        error: 'Category colour must be a valid hex colour.',
      });
      return;
    }

    const category = await updateCategoryForUser(req.user.id, categoryId, {
      categoryName,
      color,
    });
    if (!category) {
      res.status(404).json({ success: false, error: 'Category not found.' });
      return;
    }

    res.json({ success: true, category });
  } catch (error) {
    if (error?.message === 'DUPLICATE_CATEGORY') {
      res.status(409).json({
        success: false,
        error: 'A category with that name already exists.',
      });
      return;
    }
    console.error('Update category error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to update category.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function deleteCategory(req, res) {
  try {
    const categoryId = parsePositiveInt(req.params.id);
    if (!categoryId) {
      res.status(400).json({ success: false, error: 'Invalid category ID.' });
      return;
    }

    const deleted = await deleteCategoryForUser(req.user.id, categoryId);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Category not found.' });
      return;
    }

    res.json({ success: true, message: 'Category deleted successfully.' });
  } catch (error) {
    console.error('Delete category error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to delete category.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}
