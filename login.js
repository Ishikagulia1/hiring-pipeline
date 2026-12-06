document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById('error');
  const btn = document.getElementById('submit-btn');
  errorBox.textContent = '';
  btn.disabled = true;
  btn.textContent = 'Signing in...';
  try {
    await api('/auth/login', {
      method: 'POST',
      body: {
        email: document.getElementById('email').value,
        password: document.getElementById('password').value,
      },
    });
    location.href = '/';
  } catch (err) {
    errorBox.textContent = err.message;
    btn.disabled = false;
    btn.textContent = 'Log in';
  }
});
