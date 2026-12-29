# Immersive India backend

The current technical baseline is the locally held V3 architecture specification. The original workbook supplies the API-01–API-12 task IDs; its conflicting four-week scope is historical. This project currently targets one pilot shop and a one-week training schedule with two backend developers.

The teammate's extracted project is local reference material. Kavan is authorized to integrate its useful shop/product implementation in later, task-associated changes. It is excluded from Git and is not part of the API-01 checkpoint.

## Current repository state

API-01 has a solution at [ImmersiveIndia.sln](ImmersiveIndia.sln) and a Web API project at [src/ImmersiveIndia.Api/ImmersiveIndia.Api.csproj](src/ImmersiveIndia.Api/ImmersiveIndia.Api.csproj). It currently exposes only `GET /health/live`; development Swagger UI is at `/swagger` and its JSON at `/swagger/v1/swagger.json`. API-02 is not started. Do not infer other implemented endpoints from [API_CONTRACTS.md](API_CONTRACTS.md).

## Planned stack

ASP.NET Core Web API on `net10.0` and C#. API-01 uses Swashbuckle.AspNetCore 11.0.1 for development Swagger. MongoDB.Driver, MongoDB Atlas for initial shared integration, JWT Bearer authentication, and Docker are later tasks. The local machine has SDK 11.0.101, .NET 10 runtime, and .NET 10 reference pack; the `net10.0` project builds with these. Confirm compatibility with the other backend developer's machine before choosing repository-wide SDK pinning.

## Run the API (PowerShell)

From the repository root:

```powershell
dotnet restore ImmersiveIndia.sln
dotnet build ImmersiveIndia.sln --no-restore
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet run --project src/ImmersiveIndia.Api/ImmersiveIndia.Api.csproj --no-launch-profile --urls http://localhost:5187
```

Visit `http://localhost:5187/health/live` for liveness or `http://localhost:5187/swagger` for Swagger UI. Swagger is available only in Development. Liveness checks only the API process; MongoDB readiness belongs to API-02.

## Safe configuration

Use environment variables or .NET User Secrets for Atlas connection strings, JWT signing material, and authorized Admin bootstrap credentials. Do not put real values in source, examples, logs, or commits. `LocalReferences/` contains source documents for local use only and is ignored by Git. Never stage it.

## Project documents

- [RULES.md](RULES.md): workflow, ownership, and safety rules.
- [SKILLS.md](SKILLS.md): practical project procedures.
- [ARCHITECTURE.md](ARCHITECTURE.md): V3 data and service design.
- [API_CONTRACTS.md](API_CONTRACTS.md): planned endpoints and access rules.
- [TASKS.md](TASKS.md): original IDs and current ownership/status.
- [DECISIONS.md](DECISIONS.md): approved decisions and open questions.

Test and Docker instructions will be added with the implementation they describe.
