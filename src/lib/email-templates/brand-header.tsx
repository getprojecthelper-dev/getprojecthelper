import * as React from "react";
import { Img, Text } from "@react-email/components";
import { authEmailStyles } from "./auth-styles";

export function BrandHeader() {
  return (
    <Text style={authEmailStyles.brand}>
      <Img
        src="https://getprojecthelper.com/favicon.png"
        width="40"
        height="40"
        alt="Get Project helper logo"
        style={{ display: "block", margin: "0 auto 9px" }}
      />
      Get Project helper
    </Text>
  );
}
