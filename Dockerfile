FROM node:24-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:8.0 AS backend
WORKDIR /src
COPY backend/Samator.Api/Samator.Api.csproj backend/Samator.Api/
RUN dotnet restore backend/Samator.Api/Samator.Api.csproj
COPY backend/Samator.Api/ backend/Samator.Api/
RUN dotnet publish backend/Samator.Api/Samator.Api.csproj -c Release --no-restore -o /out

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=backend /out/ ./
COPY --from=frontend /src/frontend/dist/ ./wwwroot/
RUN mkdir -p /app/data && chown app:app /app/data
ENV ASPNETCORE_HTTP_PORTS=8080 \
    ConnectionStrings__Cylinders="Data Source=/app/data/cylinders.db" \
    Auth__KeyDirectory=/app/data/keys
USER app
EXPOSE 8080
ENTRYPOINT ["dotnet", "Samator.Api.dll"]
