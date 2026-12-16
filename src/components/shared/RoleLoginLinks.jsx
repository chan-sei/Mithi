const roles = [
  { label: 'Customer', href: '/login' },
  { label: 'Seller', href: '/seller/login' },
  { label: 'Finance staff', href: '/staff/login' },
  { label: 'Administrator', href: '/admin/login' },
];

export default function RoleLoginLinks({ current }) {
  return (
    <nav aria-label="Choose a sign-in page" style={{ marginTop: 18, textAlign: 'center', fontSize: 12, lineHeight: 1.8 }}>
      <p style={{ color: '#667085', marginBottom: 4 }}>Sign in as</p>
      <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '4px 14px' }}>
        {roles.map(role => role.label === current
          ? <span key={role.href} aria-current="page" style={{ color: '#344054', fontWeight: 700 }}>{role.label}</span>
          : <a key={role.href} href={role.href} style={{ color: '#b85e00', fontWeight: 600, textDecoration: 'underline' }}>{role.label}</a>)}
      </div>
    </nav>
  );
}
