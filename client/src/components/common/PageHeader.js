import Typography from '@mui/material/Typography';

/**
 * The top of every workspace page: small-caps eyebrow, title in a brass label
 * holder, a typewriter count, a short description and a right-hand action slot.
 * `children` go on a second row (search, sort, filters).
 */
export default function PageHeader({ eyebrow, title, count, description, actions, children, titleProps }) {
  return (
    <header className="page-header">
      <div className="page-header__row">
        <div className="page-header__text">
          {eyebrow && <p className="page-header__eyebrow">{eyebrow}</p>}
          <div className="page-header__plate">
            <Typography variant="h1" className="page-header__title" {...titleProps}>{title}</Typography>
            {count != null && <span className="page-header__count">{count}</span>}
          </div>
          {description && <Typography color="text.secondary" className="page-header__desc">{description}</Typography>}
        </div>
        {actions && <div className="page-header__actions">{actions}</div>}
      </div>
      {children && <div className="page-header__tools">{children}</div>}
    </header>
  );
}
