import * as React from "react";
import { authEmailStyles } from "./auth-styles";
const { main, container, h1, text, footer, brand, link, codeStyle } = authEmailStyles;

import { Body, Container, Head, Heading, Html, Link, Preview, Text } from "@react-email/components";

interface SignupEmailProps {
  siteName: string;
  siteUrl: string;
  recipient: string;
  token: string;
}

export const SignupEmail = ({ siteName, siteUrl, recipient, token }: SignupEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>
      Your {siteName} verification code is {token}
    </Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>{siteName}</Text>
        <Heading style={h1}>Your verification code</Heading>
        <Text style={text}>
          Welcome to{" "}
          <Link href={siteUrl} style={link}>
            <strong>{siteName}</strong>
          </Link>
          ! Use this code to finish creating your account:
        </Text>
        <Text style={{ ...codeStyle, letterSpacing: "8px", textAlign: "center" }}>{token}</Text>
        <Text style={text}>
          Return to the sign-up page and enter this code for <strong>{recipient}</strong>. It will
          expire shortly.
        </Text>
        <Text style={footer}>
          If you didn’t create an account, you can ignore this email. Never share this code;{" "}
          {siteName} will never ask for it by email or phone.
        </Text>
      </Container>
    </Body>
  </Html>
);

export default SignupEmail;
