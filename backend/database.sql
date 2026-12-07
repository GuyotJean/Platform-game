-- Gravity Game — MySQL Schema
-- Run once: mysql -u root -p < database.sql

CREATE DATABASE IF NOT EXISTS gravity
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE gravity;

-- Players table
CREATE TABLE IF NOT EXISTS players (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(50)  NOT NULL UNIQUE,
  email         VARCHAR(100) UNIQUE,
  password_hash VARCHAR(255) NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Temporary email verification codes
CREATE TABLE IF NOT EXISTS email_verifications (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  email      VARCHAR(100) NOT NULL,
  code       VARCHAR(10)  NOT NULL,
  expires_at DATETIME     NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email (email)
);

-- Scores table (keeps all scores; queries limit to top 10)
CREATE TABLE IF NOT EXISTS scores (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  name      VARCHAR(50)  NOT NULL,
  score     INT          NOT NULL,
  played_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_score_desc (score DESC)
);
