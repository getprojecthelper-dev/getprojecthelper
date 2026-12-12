// Email-safe monochrome tokens, independent of the application's theme.
export const authEmailStyles = {
  main: {
    backgroundColor: '#ffffff',
    fontFamily: 'Arial, Helvetica, sans-serif',
    margin: '0',
    padding: '24px 12px',
  },
  container: {
    maxWidth: '520px',
    margin: '0 auto',
    padding: '32px 28px',
    border: '1px solid #e4e4e7',
    borderRadius: '12px',
  },
  brand: {
    fontSize: '16px',
    fontWeight: 'bold',
    color: '#000000',
    margin: '0 0 32px',
    paddingBottom: '20px',
    borderBottom: '1px solid #e4e4e7',
  },
  h1: { fontSize: '26px', lineHeight: '1.25', fontWeight: 'bold', color: '#000000', margin: '0 0 16px' },
  text: { fontSize: '15px', color: '#333333', lineHeight: '1.6', margin: '0 0 20px' },
  link: { color: 'inherit', textDecoration: 'underline' },
  button: { backgroundColor: '#000000', color: '#ffffff', fontSize: '15px', fontWeight: 'bold', border: '1px solid #000000', borderRadius: '6px', padding: '14px 24px', textDecoration: 'none' },
  footer: { fontSize: '12px', color: '#666666', lineHeight: '1.6', margin: '28px 0 0', paddingTop: '20px', borderTop: '1px solid #e4e4e7' },
  codeStyle: { fontFamily: 'Courier, monospace', fontSize: '30px', fontWeight: 'bold', color: '#000000', backgroundColor: '#f4f4f5', border: '1px solid #e4e4e7', borderRadius: '8px', padding: '18px 12px', margin: '8px 0 24px' },
} satisfies Record<string, import('react').CSSProperties>