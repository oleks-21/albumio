import Typography from '@mui/material/Typography';

/**
 * "Ex Libris" frame for empty, sign-in and error states. `title` is optional
 * so a short one-line message can sit in the frame on its own.
 */
export default function Bookplate({ title, headingComponent = 'h2', children, action, className = '' }) {
  return (
    <div className={`bookplate ${className}`}>
      <p className="bookplate__mark" aria-hidden="true">Ex Libris</p>
      {title && (
        <Typography variant="h2" component={headingComponent} className="bookplate__title">{title}</Typography>
      )}
      {children && <div className="bookplate__body">{children}</div>}
      {action}
    </div>
  );
}
