CREATE TABLE user_departments(
  user_id INTEGER NOT NULL REFERENCES users(id),
  department_id INTEGER NOT NULL REFERENCES departments(id),
  PRIMARY KEY(user_id, department_id)
);
CREATE INDEX user_departments_department ON user_departments(department_id);
INSERT OR IGNORE INTO user_departments(user_id, department_id)
SELECT id, department_id FROM users WHERE department_id IS NOT NULL;
