import * as React from 'react'
import { BrandHeader } from "./brand-header";
import { authEmailStyles } from './auth-styles'
const { main, container, h1, text, footer, button } = authEmailStyles

import {
  Body,
  Button,
  Section,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Text,
} from '@react-email/components'

interface RecoveryEmailProps {
  siteName: string
  confirmationUrl: string
}

export const RecoveryEmail = ({
  siteName,
  confirmationUrl,
}: RecoveryEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head>

    </Head>
    <Preview>Reset your password for {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <BrandHeader />
        <Heading style={h1}>Reset your password</Heading>
        <Text style={text}>
          We received a request to reset your password for {siteName}. Choose a
          new password using the secure button below. This link will expire shortly.
        </Text>
        <Section style={{ textAlign: "center", margin: "8px 0 4px" }}>
          <Button className="dm-btn" style={button} href={confirmationUrl}>
          Reset Password
        </Button>
        </Section>
        <Text style={footer}>
          If you didn't request a password reset, you can safely ignore this
          email. Your password will not be changed.
        </Text>
      </Container>
    </Body>
  </Html>
)

export default RecoveryEmail

