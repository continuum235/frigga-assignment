import bcrypt from "bcrypt";
import { User } from "../models/index.js";
import { text, fail, makeToken } from "../utils.js";

export async function register(req, res) {
  const { email, password } = req.body ?? {};

  if (!text(email) || !text(password) || password.length < 8) {
    return fail(res, 400, "Email and a password of 8+ characters required");
  }
  if (await User.findOne({ email })) {
    return fail(res, 409, "Email already registered");
  }

  const hashed = await bcrypt.hash(password, 10); // never store the plain password
  const user = await User.create({ email, password: hashed });
  res.status(201).json(makeToken(user));
}

export async function login(req, res) {
  const { email, password } = req.body ?? {};

  const user = text(email) && (await User.findOne({ email }));
  const passwordOk = user && text(password) && (await bcrypt.compare(password, user.password));

  if (!passwordOk) {
    return fail(res, 401, "Wrong email or password"); // same message for both cases
  }
  res.json(makeToken(user));
}