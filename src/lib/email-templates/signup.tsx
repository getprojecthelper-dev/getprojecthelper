import * as React from "react"import { BrandHeader } from "./brand-header";
;
import { authEmailStyles } from "./auth-styles";
const { main, container, h1, text, footer, link, codeStyle } = authEmailStyles;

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
    <Preview>Your Get Project helper verification code</Preview>
    <Body style={main}>
      <Container style={container}>
        <BrandHeader />
        <Heading style={h1}>Your verification code</Heading>
        <Text style={text}>
          You’re creating a Get Project helper account. Enter the code below on the signup screen to confirm your email and continue.
        </Text>
        <Text style={{ ...codeStyle, letterSpacing: "8px", textAlign: "center" }}>{token}</Text>
        <Text style={text}>
          Return to the sign-up screen and enter this code for <strong>{recipient}</strong>. It expires 10 minutes after it was sent and can be used once.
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
