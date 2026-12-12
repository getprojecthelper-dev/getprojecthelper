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

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
}

export const MagicLinkEmail = ({
  siteName,
  confirmationUrl,
}: MagicLinkEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head>

    </Head>
    <Preview>Your login link for {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <BrandHeader />
        <Heading style={h1}>Your login link</Heading>
        <Text style={text}>
          Click the button below to log in to {siteName}. This link will expire
          shortly.
        </Text>
        <Section style={{ textAlign: "center", margin: "8px 0 4px" }}>
          <Button className="dm-btn" style={button} href={confirmationUrl}>
          Log In
        </Button>
        </Section>
        <Text style={footer}>
          If you didn't request this link, you can safely ignore this email.
        </Text>
      </Container>
    </Body>
  </Html>
)

export default MagicLinkEmail

