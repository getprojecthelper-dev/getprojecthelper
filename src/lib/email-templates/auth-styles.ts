// Email-safe monochrome tokens, independent of the application's theme.
export const authEmailStyles = {
  main: { backgroundColor: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif' },
  container: { maxWidth: '520px', margin: '0 auto', padding: '40px 24px' },
  brand: { fontSize: '15px', fontWeight: 'bold', color: '#000000', margin: '0 0 32px' },
  h1: { fontSize: '26px', fontWeight: 'bold', color: '#000000', margin: '0 0 20px' },
  text: { fontSize: '15px', color: '#333333', lineHeight: '1.6', margin: '0 0 24px' },
  link: { color: 'inherit', textDecoration: 'underline' },
  button: { backgroundColor: '#000000', color: '#ffffff', fontSize: '15px', border: '1px solid #000000', borderRadius: '6px', padding: '14px 24px', textDecoration: 'none' },
  footer: { fontSize: '12px', color: '#666666', lineHeight: '1.6', margin: '32px 0 0' },
  codeStyle: { fontFamily: 'Courier, monospace', fontSize: '28px', fontWeight: 'bold', color: '#000000', margin: '0 0 30px' },
} satisfies Record<string, import('react').CSSProperties>