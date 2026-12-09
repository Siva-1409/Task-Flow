/**
 * TaskFlow Profile & Settings Controller
 */
import {
  apiFetch,
  applyTheme,
  formatShortDate,
  getInitials,
  initAppShell,
  showToast,
  refreshIcons,
} from '/js/api.js';

function showInlineAlert(id, msg, type = 'error') {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = msg;
  el.style.display = 'block';
}

function hideInlineAlert(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.display = 'none';
}

function initProfilePage(user) {
  const form = document.getElementById('profileForm');
  if (!form) return;

  const avatar = document.getElementById('profileAvatarLg');
  const displayName = document.getElementById('profileDisplayName');
  const displayEmail = document.getElementById('profileDisplayEmail');
  const createdAtEl = document.getElementById('profileCreatedAt');
  const nameInput = document.getElementById('profileFullName');
  const emailInput = document.getElementById('profileEmail');

  const syncDisplay = (u) => {
    if (avatar) avatar.textContent = getInitials(u.fullName);
    if (displayName) displayName.textContent = u.fullName;
    if (displayEmail) displayEmail.textContent = u.email;
    if (createdAtEl) createdAtEl.textContent = formatShortDate(u.createdAt);
    if (nameInput) nameInput.value = u.fullName;
    if (emailInput) emailInput.value = u.email;

    const topName = document.getElementById('topbarUserName');
    const topAv = document.getElementById('topbarAvatar');
    const menuName = document.getElementById('menuUserName');
    const menuEmail = document.getElementById('menuUserEmail');
    if (topName) topName.textContent = u.fullName;
    if (topAv) topAv.textContent = getInitials(u.fullName);
    if (menuName) menuName.textContent = u.fullName;
    if (menuEmail) menuEmail.textContent = u.email;
  };

  syncDisplay(user);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideInlineAlert('profileAlert');

    const fullName = nameInput.value.trim();
    const email = emailInput.value.trim();
    const saveBtn = document.getElementById('profileSaveBtn');

    if (fullName.length < 2) {
      showInlineAlert('profileAlert', 'Full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showInlineAlert('profileAlert', 'Please enter a valid email address.');
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      const res = await apiFetch('/api/profile', {
        method: 'PUT',
        body: { full_name: fullName, email },
      });
      syncDisplay(res.user);
      showInlineAlert('profileAlert', 'Profile updated successfully.', 'success');
      showToast('Profile saved.', 'success');
    } catch (err) {
      showInlineAlert('profileAlert', err.message || 'Could not update profile.');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Profile';
    }
  });
}

function initSettingsPage(user) {
  const passwordForm = document.getElementById('passwordForm');
  if (!passwordForm) return;

  // Hide current password input if account has no password set yet
  const currentPwGroup = document.getElementById('currentPasswordGroup');
  if (currentPwGroup && !user.hasPassword) {
    currentPwGroup.style.display = 'none';
  }

  // 1. Change Password with 4-Digit Email OTP Verification
  const pwEmailDisplay = document.getElementById('pwOtpEmailDisplay');
  const pwOtpInput = document.getElementById('pwOtpInput');
  const pwSendOtpBtn = document.getElementById('pwSendOtpBtn');
  const pwVerifyOtpBtn = document.getElementById('pwVerifyOtpBtn');
  const pwOtpStatus = document.getElementById('pwOtpStatus');
  const pwOtpFeedback = document.getElementById('pwOtpFeedback');

  if (pwEmailDisplay) pwEmailDisplay.textContent = user.email;

  let pwOtpVerified = false;
  let pwCooldownTimer = null;

  const setPwOtpFeedback = (text, type = '') => {
    if (!pwOtpFeedback) return;
    pwOtpFeedback.className = `otp-feedback ${type}`.trim();
    pwOtpFeedback.textContent = text;
    pwOtpFeedback.style.display = 'block';
  };

  const resetPwOtp = () => {
    pwOtpVerified = false;
    if (pwOtpStatus) {
      pwOtpStatus.textContent = 'Not verified';
      pwOtpStatus.classList.remove('verified');
    }
  };

  const startPwCooldown = (seconds) => {
    let remaining = Math.max(1, Number(seconds) || 30);
    if (pwCooldownTimer) window.clearInterval(pwCooldownTimer);
    pwSendOtpBtn.disabled = true;
    pwSendOtpBtn.textContent = `Resend (${remaining}s)`;
    pwCooldownTimer = window.setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        window.clearInterval(pwCooldownTimer);
        pwCooldownTimer = null;
        pwSendOtpBtn.disabled = false;
        pwSendOtpBtn.textContent = 'Resend OTP';
      } else {
        pwSendOtpBtn.textContent = `Resend (${remaining}s)`;
      }
    }, 1000);
  };

  pwOtpInput?.addEventListener('input', () => {
    pwOtpInput.value = pwOtpInput.value.replace(/\D/g, '').slice(0, 4);
    if (pwOtpVerified) resetPwOtp();
  });

  pwSendOtpBtn?.addEventListener('click', async () => {
    hideInlineAlert('passwordAlert');
    resetPwOtp();
    pwSendOtpBtn.disabled = true;
    pwSendOtpBtn.textContent = 'Sending...';
    try {
      const res = await apiFetch('/api/profile/password/send-otp', { method: 'POST' });
      setPwOtpFeedback(
        res.message || 'A 4-digit verification code has been sent to your email. It expires in 5 minutes.',
        'success',
      );
      pwOtpInput?.focus();
      startPwCooldown(res.cooldownSeconds || 30);
    } catch (err) {
      setPwOtpFeedback(err.message || 'Could not send OTP. Please try again.', 'error');
      if (err.status === 429 && err.data?.retryAfterSeconds) {
        startPwCooldown(err.data.retryAfterSeconds);
      } else {
        pwSendOtpBtn.disabled = false;
        pwSendOtpBtn.textContent = 'Send OTP';
      }
    }
  });

  pwVerifyOtpBtn?.addEventListener('click', async () => {
    hideInlineAlert('passwordAlert');
    const otp = pwOtpInput.value.trim();
    if (!/^\d{4}$/.test(otp)) {
      setPwOtpFeedback('Enter the 4-digit OTP code.', 'error');
      pwOtpInput?.focus();
      return;
    }

    pwVerifyOtpBtn.disabled = true;
    pwVerifyOtpBtn.textContent = 'Checking...';
    try {
      await apiFetch('/api/profile/password/verify-otp', {
        method: 'POST',
        body: { otp },
      });
      pwOtpVerified = true;
      if (pwOtpStatus) {
        pwOtpStatus.textContent = 'Verified ✓';
        pwOtpStatus.classList.add('verified');
      }
      setPwOtpFeedback('OTP verified. You can now update your password.', 'success');
    } catch (err) {
      resetPwOtp();
      setPwOtpFeedback(err.message || 'Invalid 4-digit OTP.', 'error');
    } finally {
      pwVerifyOtpBtn.disabled = false;
      pwVerifyOtpBtn.textContent = 'Verify';
    }
  });

  passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideInlineAlert('passwordAlert');

    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmNewPassword').value;
    const otp = pwOtpInput.value.trim();
    const btn = document.getElementById('passwordSaveBtn');

    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      showInlineAlert(
        'passwordAlert',
        'New password must be at least 8 characters with uppercase, lowercase, and a number.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      showInlineAlert('passwordAlert', 'New passwords do not match.');
      return;
    }
    if (!/^\d{4}$/.test(otp) || !pwOtpVerified) {
      showInlineAlert('passwordAlert', 'Please send and verify the 4-digit Email OTP before updating your password.');
      pwOtpInput?.focus();
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Updating...';
    try {
      await apiFetch('/api/profile/password', {
        method: 'PUT',
        body: {
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
          otp,
        },
      });
      passwordForm.reset();
      resetPwOtp();
      if (pwOtpFeedback) pwOtpFeedback.style.display = 'none';
      if (currentPwGroup) currentPwGroup.style.display = 'flex';
      showInlineAlert('passwordAlert', 'Password updated successfully.', 'success');
      showToast('Password updated.', 'success');
    } catch (err) {
      showInlineAlert('passwordAlert', err.message || 'Could not update password.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Update Password';
    }
  });

  // 2. Theme Selection
  const syncThemeButtons = (mode) => {
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-theme-choice') === mode);
    });
  };
  syncThemeButtons(user.themePreference || 'light');

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const choice = btn.getAttribute('data-theme-choice');
      applyTheme(choice);
      syncThemeButtons(choice);
      const topBtn = document.getElementById('themeToggleBtn');
      if (topBtn) {
        topBtn.innerHTML = `<i data-lucide="${choice === 'dark' ? 'sun' : 'moon'}"></i>`;
        refreshIcons();
      }
      try {
        await apiFetch('/api/profile', {
          method: 'PUT',
          body: { theme_preference: choice },
        });
        showToast(`${choice === 'dark' ? 'Dark' : 'Light'} theme saved.`, 'success');
      } catch (err) {
        showToast(err.message || 'Theme applied locally.', 'error');
      }
    });
  });

  window.addEventListener('taskflow:themechange', (e) => {
    syncThemeButtons(e.detail?.theme || 'light');
  });

  // 3. Notification Preferences
  const prefDeadline = document.getElementById('prefDeadline');
  const prefOverdue = document.getElementById('prefOverdue');
  const prefEvents = document.getElementById('prefTaskEvents');

  if (prefDeadline) prefDeadline.checked = Boolean(user.notifyDeadline);
  if (prefOverdue) prefOverdue.checked = Boolean(user.notifyOverdue);
  if (prefEvents) prefEvents.checked = Boolean(user.notifyTaskEvents);

  document.getElementById('saveNotifPrefsBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: {
          notify_deadline: Boolean(prefDeadline?.checked),
          notify_overdue: Boolean(prefOverdue?.checked),
          notify_task_events: Boolean(prefEvents?.checked),
        },
      });
      showToast('Notification preferences saved.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not save preferences.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Preferences';
    }
  });

  // 4. Account Management (Delete Account Modal)
  const deleteModal = document.getElementById('deleteAccountModal');
  document.getElementById('openDeleteAccountBtn')?.addEventListener('click', () => {
    hideInlineAlert('deleteAccountAlert');
    document.getElementById('deleteConfirmInput').value = '';
    deleteModal?.classList.add('open');
  });
  deleteModal?.querySelectorAll('[data-close-modal]').forEach((b) =>
    b.addEventListener('click', () => deleteModal.classList.remove('open')),
  );
  deleteModal?.addEventListener('click', (e) => {
    if (e.target === deleteModal) deleteModal.classList.remove('open');
  });

  document.getElementById('deleteAccountForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideInlineAlert('deleteAccountAlert');
    const confirmation = document.getElementById('deleteConfirmInput').value.trim();
    const btn = document.getElementById('confirmDeleteAccountBtn');
    if (confirmation !== 'DELETE') {
      showInlineAlert('deleteAccountAlert', 'Type DELETE in uppercase to confirm.');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Deleting...';
    try {
      await apiFetch('/api/profile', {
        method: 'DELETE',
        body: { confirmation },
      });
      window.location.replace('/index.html');
    } catch (err) {
      showInlineAlert('deleteAccountAlert', err.message || 'Could not delete account.');
      btn.disabled = false;
      btn.textContent = 'Delete Account Permanently';
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  const isProfile = window.location.pathname.includes('profile');
  const user = await initAppShell({
    activeNav: isProfile ? 'profile' : 'settings',
    pageTitle: isProfile ? 'Profile' : 'Settings',
  });
  if (!user) return;

  initProfilePage(user);
  initSettingsPage(user);
  refreshIcons();
});
