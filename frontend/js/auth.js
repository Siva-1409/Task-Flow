/**
 * TaskFlow Authentication Pages Controller (Login, Register with 4-Digit Email OTP, Password Recovery)
 */
import { apiFetch, initSavedTheme, refreshIcons } from '/js/api.js';

initSavedTheme();

function showAuthAlert(containerId, message, type = 'error') {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.style.display = 'block';
}

function hideAuthAlert(containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.style.display = 'none';
  el.textContent = '';
}

function evaluatePasswordStrength(password) {
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score++;
  return score;
}

async function redirectIfAlreadySignedIn() {
  try {
    const res = await apiFetch('/api/auth/me');
    if (res?.user) {
      window.location.replace('/dashboard.html');
    }
  } catch {
    // Not signed in — stay on auth page
  }
}

function initLoginPage() {
  const form = document.getElementById('loginForm');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAuthAlert('loginAlert');

    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const rememberMe = document.getElementById('rememberMe').checked;
    const submitBtn = document.getElementById('loginSubmitBtn');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showAuthAlert('loginAlert', 'Please enter a valid email address.');
      return;
    }
    if (!password) {
      showAuthAlert('loginAlert', 'Please enter your password.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: { email, password, remember_me: rememberMe },
      });
      window.location.replace('/dashboard.html');
    } catch (err) {
      showAuthAlert('loginAlert', err.message || 'Sign in failed.');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
    }
  });

  // Password Recovery Modal
  const forgotBtn = document.getElementById('openForgotModalBtn');
  const modal = document.getElementById('forgotModal');
  const closeBtns = modal?.querySelectorAll('[data-close-forgot]');
  const forgotForm = document.getElementById('forgotForm');

  forgotBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    hideAuthAlert('forgotAlert');
    modal?.classList.add('open');
  });

  closeBtns?.forEach((b) =>
    b.addEventListener('click', () => modal?.classList.remove('open')),
  );

  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });

  forgotForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAuthAlert('forgotAlert');
    const email = document.getElementById('forgotEmail').value.trim();
    const btn = document.getElementById('forgotSubmitBtn');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showAuthAlert('forgotAlert', 'Please enter a valid email address.');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Sending...';
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      showAuthAlert(
        'forgotAlert',
        res.message || 'Password reset instructions have been sent.',
        'success',
      );
    } catch (err) {
      showAuthAlert('forgotAlert', err.message || 'Recovery request failed.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Request Password Reset';
    }
  });

  // Reset Password Modal (triggered if user opened link with ?reset_token=...)
  const urlParams = new URLSearchParams(window.location.search);
  const resetToken = urlParams.get('reset_token');
  const resetModal = document.getElementById('resetModal');
  const resetForm = document.getElementById('resetForm');

  if (resetToken && resetModal) {
    resetModal.classList.add('open');
  }

  resetModal?.querySelectorAll('[data-close-reset]').forEach((b) =>
    b.addEventListener('click', () => {
      resetModal.classList.remove('open');
      window.history.replaceState({}, '', '/login.html');
    }),
  );

  resetForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAuthAlert('resetAlert');
    const newPassword = document.getElementById('resetNewPassword').value;
    const confirmPassword = document.getElementById('resetConfirmPassword').value;
    const btn = document.getElementById('resetSubmitBtn');

    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      showAuthAlert(
        'resetAlert',
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      showAuthAlert('resetAlert', 'Passwords do not match.');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: { token: resetToken, new_password: newPassword },
      });
      resetModal.classList.remove('open');
      window.history.replaceState({}, '', '/login.html');
      showAuthAlert(
        'loginAlert',
        res.message || 'Password reset complete. Sign in with your new password.',
        'success',
      );
    } catch (err) {
      showAuthAlert('resetAlert', err.message || 'Could not reset password.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save New Password';
    }
  });
}

function initRegisterPage() {
  const form = document.getElementById('registerForm');
  if (!form) return;

  const emailInput = document.getElementById('regEmail');
  const otpInput = document.getElementById('regOtpInput');
  const sendOtpBtn = document.getElementById('regSendOtpBtn');
  const verifyOtpBtn = document.getElementById('regVerifyOtpBtn');
  const otpStatus = document.getElementById('regOtpStatus');
  const otpFeedback = document.getElementById('regOtpFeedback');
  const pwInput = document.getElementById('regPassword');
  const bars = document.querySelectorAll('.strength-bar');
  const strengthLabel = document.getElementById('strengthLabel');

  let otpVerified = false;
  let verifiedEmail = '';
  let cooldownTimer = null;

  const setOtpFeedback = (text, type = '') => {
    if (!otpFeedback) return;
    otpFeedback.className = `otp-feedback ${type}`.trim();
    otpFeedback.textContent = text;
    otpFeedback.style.display = 'block';
  };

  const resetOtpVerification = () => {
    otpVerified = false;
    verifiedEmail = '';
    if (otpStatus) {
      otpStatus.textContent = 'Not verified';
      otpStatus.classList.remove('verified');
    }
  };

  const startCooldown = (seconds) => {
    let remaining = Math.max(1, Number(seconds) || 30);
    if (cooldownTimer) window.clearInterval(cooldownTimer);
    sendOtpBtn.disabled = true;
    sendOtpBtn.textContent = `Resend (${remaining}s)`;
    cooldownTimer = window.setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        window.clearInterval(cooldownTimer);
        cooldownTimer = null;
        sendOtpBtn.disabled = false;
        sendOtpBtn.textContent = 'Resend OTP';
      } else {
        sendOtpBtn.textContent = `Resend (${remaining}s)`;
      }
    }, 1000);
  };

  emailInput?.addEventListener('input', () => {
    if (otpVerified && emailInput.value.trim().toLowerCase() !== verifiedEmail) {
      resetOtpVerification();
      if (otpFeedback) otpFeedback.style.display = 'none';
    }
  });

  otpInput?.addEventListener('input', () => {
    otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 4);
    if (otpVerified) {
      resetOtpVerification();
    }
  });

  sendOtpBtn?.addEventListener('click', async () => {
    hideAuthAlert('registerAlert');
    const email = emailInput.value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setOtpFeedback('Enter a valid email address first.', 'error');
      emailInput.focus();
      return;
    }

    resetOtpVerification();
    sendOtpBtn.disabled = true;
    sendOtpBtn.textContent = 'Sending...';

    try {
      const res = await apiFetch('/api/auth/send-otp', {
        method: 'POST',
        body: { email },
      });
      setOtpFeedback(
        res.message || 'A 4-digit OTP has been sent to your email. It expires in 5 minutes.',
        'success',
      );
      otpInput?.focus();
      startCooldown(res.cooldownSeconds || 30);
    } catch (err) {
      setOtpFeedback(err.message || 'Could not send OTP. Please try again.', 'error');
      if (err.status === 429 && err.data?.retryAfterSeconds) {
        startCooldown(err.data.retryAfterSeconds);
      } else {
        sendOtpBtn.disabled = false;
        sendOtpBtn.textContent = 'Send OTP';
      }
    }
  });

  verifyOtpBtn?.addEventListener('click', async () => {
    hideAuthAlert('registerAlert');
    const email = emailInput.value.trim();
    const otp = otpInput.value.trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setOtpFeedback('Enter a valid email address first.', 'error');
      return;
    }
    if (!/^\d{4}$/.test(otp)) {
      setOtpFeedback('Enter the 4-digit OTP sent to your email.', 'error');
      otpInput.focus();
      return;
    }

    verifyOtpBtn.disabled = true;
    verifyOtpBtn.textContent = 'Checking...';
    try {
      const res = await apiFetch('/api/auth/verify-otp', {
        method: 'POST',
        body: { email, otp },
      });
      otpVerified = true;
      verifiedEmail = email.toLowerCase();
      if (otpStatus) {
        otpStatus.textContent = 'Verified ✓';
        otpStatus.classList.add('verified');
      }
      setOtpFeedback(
        res.message || 'Email verified. You can now create your account.',
        'success',
      );
    } catch (err) {
      resetOtpVerification();
      setOtpFeedback(err.message || 'Invalid 4-digit OTP.', 'error');
    } finally {
      verifyOtpBtn.disabled = false;
      verifyOtpBtn.textContent = 'Verify';
    }
  });

  pwInput?.addEventListener('input', () => {
    const score = evaluatePasswordStrength(pwInput.value);
    const labels = [
      'Use at least 8 characters with uppercase, lowercase, and a number',
      'Weak — add uppercase letters and numbers',
      'Fair — add numbers or extra length',
      'Good — meets security requirements',
      'Strong password',
    ];
    const cls = ['', 's-weak', 's-fair', 's-good', 's-strong'][score];
    bars.forEach((bar, idx) => {
      bar.className = 'strength-bar';
      if (idx < score && cls) bar.classList.add(cls);
    });
    if (strengthLabel) strengthLabel.textContent = labels[score];
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAuthAlert('registerAlert');

    const fullName = document.getElementById('regFullName').value.trim();
    const email = emailInput.value.trim();
    const otp = otpInput.value.trim();
    const password = pwInput.value;
    const confirmPassword = document.getElementById('regConfirmPassword').value;
    const submitBtn = document.getElementById('registerSubmitBtn');

    if (fullName.length < 2) {
      showAuthAlert('registerAlert', 'Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showAuthAlert('registerAlert', 'Please enter a valid email address.');
      return;
    }
    if (!/^\d{4}$/.test(otp) || !otpVerified || email.toLowerCase() !== verifiedEmail) {
      showAuthAlert(
        'registerAlert',
        'Please send and verify the 4-digit Email OTP before creating your account.',
      );
      otpInput?.focus();
      return;
    }
    if (
      password.length < 8 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password)
    ) {
      showAuthAlert(
        'registerAlert',
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.',
      );
      return;
    }
    if (password !== confirmPassword) {
      showAuthAlert('registerAlert', 'Passwords do not match.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating account...';

    try {
      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: {
          full_name: fullName,
          email,
          otp,
          password,
          confirm_password: confirmPassword,
        },
      });
      showAuthAlert('registerAlert', 'Account created. Redirecting to your workspace...', 'success');
      window.setTimeout(() => window.location.replace('/dashboard.html'), 400);
    } catch (err) {
      showAuthAlert('registerAlert', err.message || 'Registration failed.');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  redirectIfAlreadySignedIn();
  initLoginPage();
  initRegisterPage();
  refreshIcons();
});
