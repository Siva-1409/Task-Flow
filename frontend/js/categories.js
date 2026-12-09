/**
 * TaskFlow Category Management Controller
 */
import {
  apiFetch,
  escapeHtml,
  initAppShell,
  showToast,
  showConfirmDialog,
  refreshIcons,
} from '/js/api.js';

const PRESET_COLORS = [
  '#4F46E5',
  '#0284C7',
  '#16A34A',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#0D9488',
  '#64748B',
];

let categories = [];
let editingId = null;

function renderCategories() {
  const container = document.getElementById('categoriesGrid');
  if (!container) return;

  if (categories.length === 0) {
    container.innerHTML = `
      <div class="surface empty-state" style="grid-column: 1 / -1">
        <div class="empty-state-icon"><i data-lucide="folder-plus"></i></div>
        <h3>No categories yet</h3>
        <p>Group your work, study, and personal tasks into custom colour-coded categories.</p>
        <button type="button" class="btn btn-primary" id="emptyNewCatBtn">Create Category</button>
      </div>
    `;
    document.getElementById('emptyNewCatBtn')?.addEventListener('click', () => openCategoryModal(null));
    refreshIcons();
    return;
  }

  container.innerHTML = categories
    .map((cat) => {
      const pct = cat.taskCount > 0 ? Math.round((cat.completedCount / cat.taskCount) * 100) : 0;
      return `
        <article class="category-card">
          <div class="category-card-head">
            <div class="category-title-wrap">
              <span class="category-swatch-lg" style="background:${escapeHtml(cat.color)}"></span>
              <h3>${escapeHtml(cat.categoryName)}</h3>
            </div>
            <div class="row-actions">
              <button type="button" class="icon-btn" style="width:32px;height:32px" data-edit-cat="${cat.id}" title="Edit category" aria-label="Edit ${escapeHtml(cat.categoryName)}">
                <i data-lucide="pencil" style="width:15px;height:15px"></i>
              </button>
              <button type="button" class="icon-btn" style="width:32px;height:32px;color:var(--danger)" data-delete-cat="${cat.id}" title="Delete category" aria-label="Delete ${escapeHtml(cat.categoryName)}">
                <i data-lucide="trash-2" style="width:15px;height:15px"></i>
              </button>
            </div>
          </div>

          <div>
            <div class="meta-line" style="justify-content:space-between; margin-bottom:8px">
              <span class="mono-num">${cat.taskCount} ${cat.taskCount === 1 ? 'task' : 'tasks'}</span>
              <span class="mono-num">${pct}% complete</span>
            </div>
            <div class="progress-track" style="height:6px">
              <div class="progress-fill" style="width:${pct}%; background:${escapeHtml(cat.color)}"></div>
            </div>
          </div>

          <div style="padding-top:10px; border-top:1px solid var(--border-subtle); display:flex; justify-content:space-between; align-items:center">
            <span class="mono-num" style="font-size:12px; color:var(--text-muted)">${escapeHtml(cat.color)}</span>
            <a href="/tasks.html?category_id=${cat.id}" class="auth-link" style="font-size:13px">View tasks →</a>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('[data-edit-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = categories.find((c) => c.id === Number(btn.getAttribute('data-edit-cat')));
      if (cat) openCategoryModal(cat);
    });
  });

  container.querySelectorAll('[data-delete-cat]').forEach((btn) => {
    btn.addEventListener('click', () => confirmDeleteCategory(Number(btn.getAttribute('data-delete-cat'))));
  });

  refreshIcons();
}

async function loadCategories() {
  try {
    const res = await apiFetch('/api/categories');
    categories = res.categories || [];
    renderCategories();
  } catch (err) {
    showToast(err.message || 'Failed to load categories.', 'error');
  }
}

function renderColorPresets(selected) {
  const palette = document.getElementById('colorPresets');
  if (!palette) return;
  palette.innerHTML = PRESET_COLORS.map(
    (hex) => `
      <button type="button" class="color-dot-btn ${hex.toLowerCase() === selected.toLowerCase() ? 'active' : ''}"
        style="background:${hex}" data-color="${hex}" aria-label="Select colour ${hex}"></button>
    `,
  ).join('');

  palette.querySelectorAll('[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.getAttribute('data-color');
      document.getElementById('categoryColor').value = hex;
      renderColorPresets(hex);
    });
  });
}

function openCategoryModal(cat) {
  editingId = cat ? cat.id : null;
  const modal = document.getElementById('categoryModal');
  const alertEl = document.getElementById('categoryFormAlert');
  if (alertEl) alertEl.style.display = 'none';

  document.getElementById('categoryModalTitle').textContent = cat
    ? 'Edit Category'
    : 'New Category';
  document.getElementById('categorySaveBtn').textContent = cat
    ? 'Save Changes'
    : 'Create Category';

  const color = cat?.color || '#4F46E5';
  document.getElementById('categoryName').value = cat?.categoryName || '';
  document.getElementById('categoryColor').value = color;
  renderColorPresets(color);

  modal?.classList.add('open');
}

async function confirmDeleteCategory(categoryId) {
  const cat = categories.find((c) => c.id === categoryId);
  const confirmed = await showConfirmDialog({
    title: 'Delete category',
    message: `Delete "${cat?.categoryName || 'this category'}"? Existing tasks in this category will remain intact and become uncategorized.`,
    confirmLabel: 'Delete Category',
    danger: true,
  });
  if (!confirmed) return;

  try {
    await apiFetch(`/api/categories/${categoryId}`, { method: 'DELETE' });
    showToast('Category deleted.', 'success');
    await loadCategories();
  } catch (err) {
    showToast(err.message || 'Could not delete category.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initAppShell({ activeNav: 'categories', pageTitle: 'Categories' });
  if (!user) return;

  const modal = document.getElementById('categoryModal');
  document.getElementById('newCategoryBtn')?.addEventListener('click', () => openCategoryModal(null));
  modal?.querySelectorAll('[data-close-modal]').forEach((b) =>
    b.addEventListener('click', () => modal.classList.remove('open')),
  );
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });

  document.getElementById('categoryColor')?.addEventListener('input', (e) => {
    renderColorPresets(e.target.value);
  });

  document.getElementById('categoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('categoryFormAlert');
    const saveBtn = document.getElementById('categorySaveBtn');
    if (alertEl) alertEl.style.display = 'none';

    const categoryName = document.getElementById('categoryName').value.trim();
    const color = document.getElementById('categoryColor').value.trim();

    if (!categoryName) {
      alertEl.className = 'alert alert-error';
      alertEl.textContent = 'Category name is required.';
      alertEl.style.display = 'block';
      return;
    }

    saveBtn.disabled = true;
    const orig = saveBtn.textContent;
    saveBtn.textContent = 'Saving...';

    try {
      if (editingId) {
        await apiFetch(`/api/categories/${editingId}`, {
          method: 'PUT',
          body: { category_name: categoryName, color },
        });
        showToast('Category updated.', 'success');
      } else {
        await apiFetch('/api/categories', {
          method: 'POST',
          body: { category_name: categoryName, color },
        });
        showToast('Category created.', 'success');
      }
      modal.classList.remove('open');
      await loadCategories();
    } catch (err) {
      alertEl.className = 'alert alert-error';
      alertEl.textContent = err.message || 'Could not save category.';
      alertEl.style.display = 'block';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = orig;
    }
  });

  await loadCategories();
});
