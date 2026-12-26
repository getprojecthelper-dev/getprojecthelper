/** Ready project topics offered on the workspace home. Domains match project setup. */
export interface StarterTopic {
  title: string;
  summary: string;
  stack: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  domain: "data_science" | "software" | "cybersecurity" | "it";
}

export const TOPIC_FIELDS: { value: StarterTopic["domain"]; label: string }[] = [
  { value: "data_science", label: "Data science" },
  { value: "software", label: "Software" },
  { value: "cybersecurity", label: "Cybersecurity" },
  { value: "it", label: "IT and networks" },
];

export const STARTER_TOPICS: StarterTopic[] = [
  {
    title: "Hospital readmission risk",
    summary:
      "Estimate which patients may return within 30 days, and show what drives the estimate.",
    stack: "Python, pandas, scikit-learn",
    level: "Intermediate",
    domain: "data_science",
  },
  {
    title: "Lab equipment booking",
    summary: "Let students reserve shared lab equipment without double bookings.",
    stack: "React, Node.js, PostgreSQL",
    level: "Beginner",
    domain: "software",
  },
  {
    title: "Phishing email checker",
    summary: "Score a suspicious email and explain which parts of it look unsafe.",
    stack: "Python, scikit-learn, Flask",
    level: "Intermediate",
    domain: "cybersecurity",
  },
  {
    title: "Campus network monitor",
    summary: "Watch devices on a small network and raise an alert when one stops responding.",
    stack: "Python, SNMP, Grafana",
    level: "Intermediate",
    domain: "it",
  },
  {
    title: "Crop yield forecast",
    summary: "Forecast district crop yields from past harvests, rainfall and temperature.",
    stack: "Python, pandas, XGBoost",
    level: "Intermediate",
    domain: "data_science",
  },
  {
    title: "Shared expense splitter",
    summary: "Track what a group spends and work out the fewest payments to settle up.",
    stack: "React, Express, SQLite",
    level: "Beginner",
    domain: "software",
  },
  {
    title: "Login attack detector",
    summary: "Read server logs, spot password guessing and report the accounts under attack.",
    stack: "Python, pandas, Streamlit",
    level: "Beginner",
    domain: "cybersecurity",
  },
  {
    title: "Help desk ticket system",
    summary: "Record support requests, assign them and show which ones are overdue.",
    stack: "Django, PostgreSQL",
    level: "Beginner",
    domain: "it",
  },
  {
    title: "Product review summariser",
    summary: "Group thousands of reviews by theme and show what customers praise or dislike.",
    stack: "Python, spaCy, Streamlit",
    level: "Intermediate",
    domain: "data_science",
  },
  {
    title: "Live code review room",
    summary: "Let two people read the same code, comment on lines and see changes as they happen.",
    stack: "React, Node.js, WebSockets",
    level: "Advanced",
    domain: "software",
  },
  {
    title: "Web app security scanner",
    summary: "Check a site you own for missing security headers and common weak settings.",
    stack: "Python, Requests, Flask",
    level: "Advanced",
    domain: "cybersecurity",
  },
  {
    title: "Backup and restore checker",
    summary: "Run scheduled backups, test that they restore and keep a record of each result.",
    stack: "Bash, Python, Docker",
    level: "Advanced",
    domain: "it",
  },
];
