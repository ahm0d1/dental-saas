import { Metadata } from "next";
import React from "react";
import Error404Content from "./Error404Content";

export const metadata: Metadata = {
  title: "Page Not Found",
  description: "Page not found - Dental Clinic Management System",
};

export default function Error404() {
  return <Error404Content />;
}
