// The centred card used by the login and sign-up screens.
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';

export default function AuthCard({ title, children, onSubmit }) {
  return (
    <div className="center">
      <motion.form
        className="card form auth"
        onSubmit={onSubmit}
        initial={{ opacity: 0, y: 30, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
      >
        <Link to="/" aria-label="Back to the home page">
          <img src="/logo.png" alt="DHARA" />
        </Link>
        <h1>{title}</h1>
        {children}
      </motion.form>
    </div>
  );
}
