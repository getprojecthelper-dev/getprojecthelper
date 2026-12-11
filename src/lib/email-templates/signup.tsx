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
        <Text style={brand}>Project Helper</Text>
        <Heading style={h1}>Verify your email</Heading>
        <Text style={text}>
          Thanks for signing up for{" "}
          <Link href={siteUrl} style={link}>
            <strong>{siteName}</strong>
          </Link>
          !
        </Text>
        <Text style={text}>
          Enter this code on the sign-up screen to verify{" "}
          <Link href={`mailto:${recipient}`} style={link}>
            {recipient}
          </Link>
          :
        </Text>
        <Text style={{ ...codeStyle, letterSpacing: "8px", textAlign: "center" }}>{token}</Text>
        <Text style={text}>
          Your workspace opens only after the correct code is verified. If you didn't create an
          account, you can safely ignore this email.
        </Text>
        <Text style={footer}>
          Never share this code with anyone. Project Helper will never ask for it by email or phone.
        </Text>
      </Container>
    </Body>
  </Html>
);

export default SignupEmail;
