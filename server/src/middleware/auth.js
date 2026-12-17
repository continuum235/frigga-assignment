import jwt from "jsonwebtoken";
import { secret, fail } from "../utils.js";

// Runs before protected routes. Lets the request through only if the token is valid.
export function requireLogin(req, res, next) {
  try {
    const header = req.headers.authorization;   // "Bearer <token>"
    const token = header?.split(" ")[1];        // take the part after "Bearer"
    req.userId = jwt.verify(token, secret).id;  // throws if fake or expired
    next();                                     // OK, continue to the controller
  } catch {
    fail(res, 401, "Please log in");
  }
}