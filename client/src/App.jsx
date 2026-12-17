import { useState } from "react";
import { api } from "./api.js";
import Dashboard from "./Dashboard.jsx";

export default function App() {
  // A saved token means the user is already logged in.
  const [token, setToken] = useState(localStorage.getItem("token"));
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));

    // The submit button's value is "login" or "register".
    const route = event.nativeEvent.submitter.value;
    try {
      const result = await api(`/${route}`, "POST", body);
      localStorage.setItem("token", result.token);
      setToken(result.token);
      setMessage("");
    } catch (error) {
      setMessage(error.message);
    }
  }

  function logout() {
    localStorage.removeItem("token");
    setToken(null);
  }

  if (token) {
    return <Dashboard logout={logout} />;
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <span className="brand-mark">MS</span>
          <span className="brand-name">Software Project Monitoring System</span>
        </div>
        <h1>Welcome back</h1>
        <p className="auth-copy">A simple dashboard for your CI/CD pipeline runs.</p>
        <label>
          Email
          <input name="email" type="email" placeholder="you@example.com" required />
        </label>
        <label>
          Password
          <input name="password" type="password" placeholder="8 characters or more" required />
        </label>
        {message && <p className="notice error">{message}</p>}
        <div className="auth-actions">
          <button className="button" type="submit" value="login">Log in</button>
          <button className="button secondary" type="submit" value="register">Register</button>
        </div>
      </form>
    </main>
  );
}
