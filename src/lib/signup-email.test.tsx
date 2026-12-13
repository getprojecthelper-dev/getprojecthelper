import * as React from "react";
import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { SignupEmail } from "./email-templates/signup";

describe("signup verification email", () => {
  it("shows the OTP needed to verify the account", async () => {
    const html = await render(
      <SignupEmail
        siteName="Get Project Helper"
        siteUrl="https://getprojecthelper.com"
        recipient="student@example.test"
        token="123456"
      />,
    );
    expect(html).toContain("123456");
    expect(html).toContain("Return to the sign-up screen");
    expect(html).toContain("student@example.test");
  });
});
