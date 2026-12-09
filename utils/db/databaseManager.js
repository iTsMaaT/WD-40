import Database from "better-sqlite3";
import mysql from "mysql2/promise";
import { drizzle as drizzleSqlite } from "drizzle-orm/better-sqlite3";
import { drizzle as drizzleMysql } from "drizzle-orm/mysql2";
import { migrateMysql, migrateSqlite } from "./databaseMigrator.js";
import * as sqliteSchema from "./schemas/sqlite.js";
import * as mysqlSchema from "./schemas/mysql.js";

const SCHEMAS = { sqlite: sqliteSchema, mysql: mysqlSchema };

let instance;

/**
 * Class representing a Database Manager.
 */
class DatabaseManager {
    driver = "mysql";

    /**
     * Create a DatabaseManager instance.
     * @throws {Error} Throws an error if an instance of DatabaseManager already exists.
     */
    constructor() {
        if (instance) throw new Error("Cannot instantiate multiple DB Managers");
        instance = this;
        // eslint-disable-next-line no-useless-assignment
        let drizzle = null;

        if (!this.dbExists()) return;

        if (process.env.DATABASE_URL.startsWith("sqlite:")) {
            // Set driver to SQLITE & configure drizzle to use sqlite database
            this.driver = "sqlite";
            this._dbPool = new Database(process.env.DATABASE_URL.substring(7), { fileMustExist: false });
            this._dbPool.pragma("journal_mode = WAL"); // Recommened for performance

            // Run migration that needs to be run
            migrateSqlite(this._dbPool);
            console.info("Database migrations were executed successfully.");

            // Get the necessary drizzle driver for SQLITE
            drizzle = drizzleSqlite;
        } else {
            // Set driver to MYSQL & configure drizzle to use MySQL database
            this.driver = "mysql";
            this._dbPool = mysql.createPool({
                uri: process.env.DATABASE_URL,
                waitForConnections: true,
                connectionLimit: 2,
            });

            // Run migration that needs to be run
            (async () => {
                const conn = await this._dbPool.getConnection();
                try {
                    return await migrateMysql(conn);
                } finally {
                    this._dbPool.releaseConnection(conn);
                }
            })()
                .then(() => console.info("Database migrations were executed successfully."))
                .catch((error) => console.error("Database migrations failed:", error));

            // Get the necessary drizzle driver for MYSQL
            drizzle = drizzleMysql;
        }


        /**
         * The Drizzle ORM instance for the database.
         */
        this._drizzle = drizzle(this._dbPool);
    }

    /**
     * Get the Drizzle ORM instance.
     * @returns {drizzle} The Drizzle ORM instance.
     */
    get drizzle() {
        return this._drizzle;
    }

    /**
     * Get a MySQL connection from the pool.
     * @returns {Promise<mysql.PoolConnection>} A MySQL connection from the pool.
     * @throws {Error} Throws an error if unable to establish a connection.
     */
    async getConnection() {
        if (this.driver == "sqlite") return true; // No need to check for sqlite
        try {
            const connection = await this._dbPool.getConnection();
            return connection;
        } catch (error) {
            console.error("Error getting a database connection:", error);
            throw error;
        }
    }

    /**
     * Checks if the database is connected.
     * 
     * @returns {Promise<boolean>} Resolves to `true` if the database connection is successful, otherwise `false`.
     */
    async dbConnected() {
        try {
            await this.getConnection();
            return true;
        } catch (error) {
            return false;
        }
    }

    /** 
     * Checks if the database connection is configured.
     * 
     * @returns {boolean} Returns `true` if the database connection is configured, otherwise `false`.
     */
    dbExists() {
        if (process.env.DATABASE_URL) return true;
        return false;
    }

    getSchema() {
        return SCHEMAS[this.driver];
    }

    close() {
        if (this.driver != "sqlite") return; // Only needed for SQLite
        this._dbPool.close();
    }
}

/**
 * The singleton instance of the DatabaseManager.
 * @type {DatabaseManager}
 */
const dbManager = new DatabaseManager();
Object.freeze(dbManager);

export default dbManager;
