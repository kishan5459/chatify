<h1 align="center">✨ Chatify - Full-Stack Chat App ✨</h1>

Check out the live web: [https://chatify-f8jr.onrender.com](https://chatify-f8jr.onrender.com)

> ⚠️ **Note:** Chatify is deployed on a free-tier server. This means the backend may take a few seconds to start if the server has been idle due to inactivity.

---

## Highlights

- 🔐 **Custom JWT Authentication** (no 3rd-party auth)
- ⚡ **Real-time Messaging** via Socket.io
- 🟢 **Online/Offline Presence Indicators**
- 🔔 **Notification & Typing Sounds** (with toggle)
- 🗂️ **Image Uploads** to S3 (or local disk in development)
- 🧰 **REST API** built with Node.js & Express
- 🧱 **MongoDB** for data persistence
- 🏎️ **Redis Caching** for faster responses (contacts & messages)
- 🚦 **API Rate-Limiting** powered by Arcjet
- 🎨 **Beautiful UI** built with React, Tailwind CSS & DaisyUI
- 🧠 **State Management** with Zustand

---

## Features

- Real-time one-to-one messaging
- Online/offline status for users
- Typing indicators for active chats
- Image messages stored in S3 (local disk in development)
- Chat partners listing with caching for performance
- User registration, login, and JWT-based authentication
- RESTful API endpoints for users, messages, and contacts
- Rate-limiting to protect APIs
- Clean responsive frontend with Tailwind & DaisyUI

---

## Live Demo

Access Chatify online: [https://chatify-f8jr.onrender.com](https://chatify-f8jr.onrender.com)

---

## Tech Stack

- **Backend:** Node.js, Express, MongoDB, Redis, AWS S3, Socket.io
- **Frontend:** React, Tailwind CSS, DaisyUI, Zustand
- **Authentication:** JWT
- **Caching:** Redis (Upstash)
- **Real-time:** Socket.io
- **Rate-limiting:** Arcjet

## 🎥 Demo Video

[Watch the demo](https://drive.google.com/file/d/1M7X0WHDHZLRDXMfb4cFH4ruDA_2vesY7/view?usp=drive_link)

change quality to 720p and increase speed(if you need) for better experience while playing video

---

## AWS deployment (DevOps work)

The app runs as a single container on **ECS Fargate** behind an **Application Load Balancer**. All infrastructure is Terraform, and every change passes a DevSecOps pipeline in GitHub Actions.

```
Browser --HTTPS--> ALB (ACM certificate, HTTP -> HTTPS redirect)
                    |
                    v
             ECS Fargate service (1-2 tasks, auto scaling)
             one Node container: React build + REST API + Socket.io
              |            |             |              |
              v            v             v              v
         MongoDB Atlas  Upstash Redis  S3 (uploads)  SSM Parameter Store
                        (Socket.io     private,      (secrets, injected
                         adapter +     read via task  at task start)
                         cache)        role
```

| Area | What is used |
| --- | --- |
| Infrastructure as code | Terraform with modules, S3 remote state (native lockfile), budget alarm |
| Compute | ECS Fargate, ECR (immutable tags, scan on push), ECS target-tracking auto scaling |
| Network | Own VPC, public subnets, security groups (only the ALB reaches the tasks) |
| Secrets | SSM Parameter Store SecureString, never in git or in the image |
| Identity | Least-privilege IAM task roles, GitHub Actions OIDC (no stored AWS keys) |
| Observability | CloudWatch logs, alarms and an SNS email topic |
| CI/CD | GitHub Actions: tests, then a manual deploy workflow that builds, scans, pushes and rolls out |

### Security checks in CI

| Tool | Checks |
| --- | --- |
| Gitleaks | Secrets in the full git history |
| SonarCloud | Code quality, bugs, coverage gate |
| Hadolint | Dockerfile best practices |
| Checkov | Terraform misconfigurations (exceptions are inline with a reason) |
| Trivy | Image vulnerabilities; HIGH and CRITICAL fail the build |
| npm audit | Dependency vulnerabilities |

### Why there is no CloudFront

The first design put the React build in S3 behind CloudFront. AWS refused to create the distribution (`Your account must be verified before you can add new CloudFront resources`) on this new account. Instead of waiting for that, the design was simplified: the Node container serves the React build itself, and the ALB terminates HTTPS with a free ACM certificate for a custom subdomain. The cookie keeps its `Secure` flag. The CloudFront version is kept in git as the tag `cloudfront-design`.

Trade-off: static files are no longer cached at an edge location. Hashed assets are sent with a one-year `Cache-Control`, so browsers still cache them.

### Status

- Done and verified: CI pipeline (all checks green), tests with coverage, hardened image, Terraform code that validates and passes Checkov and tflint, AWS state backend and budget.
- The full stack is created only for a short demo and destroyed afterwards to avoid cost, so there is no permanently running URL. Proof of a run is added here after each demo.

### Run locally

```bash
docker compose up --build
```
