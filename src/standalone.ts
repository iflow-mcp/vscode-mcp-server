#!/usr/bin/env node

/**
 * Standalone MCP Server Entry Point
 * This file allows the VS Code MCP Server to run independently without VS Code
 */

import { MCPServer, ToolConfiguration } from './server';
import * as fs from 'fs';
import * as path from 'path';
import { spawn } from 'child_process';

// Mock VS Code Terminal for standalone mode
class MockTerminal {
    name: string = 'MCP Shell Commands';
    exitStatus: undefined = undefined;

    constructor() {}

    sendText(text: string, addNewLine?: boolean): void {
        console.log(`[Terminal] ${text}`);
        // Execute the command directly in standalone mode
        if (text.trim()) {
            const child = spawn('sh', ['-c', text], { 
                stdio: 'inherit',
                cwd: process.cwd()
            });
            
            child.on('error', (error) => {
                console.error(`[Terminal] Command failed: ${error.message}`);
            });
        }
    }

    show(preserveFocus?: boolean): void {
        console.log('[Terminal] Terminal shown');
    }

    hide(): void {
        console.log('[Terminal] Terminal hidden');
    }

    dispose(): void {
        console.log('[Terminal] Terminal disposed');
    }
}

// Mock file listing function for standalone mode
async function listWorkspaceFiles(dirPath: string, recursive: boolean = false): Promise<Array<{path: string, type: 'file' | 'directory'}>> {
    const results: Array<{path: string, type: 'file' | 'directory'}> = [];

    try {
        const fullPath = path.resolve(process.cwd(), dirPath);

        if (!fs.existsSync(fullPath)) {
            throw new Error(`Path does not exist: ${fullPath}`);
        }

        const stat = fs.statSync(fullPath);
        if (!stat.isDirectory()) {
            // If it's a file, return the file itself
            return [{
                path: dirPath,
                type: 'file'
            }];
        }

        const entries = fs.readdirSync(fullPath, { withFileTypes: true });

        for (const entry of entries) {
            const entryPath = path.join(dirPath, entry.name);
            const fullEntryPath = path.join(fullPath, entry.name);

            results.push({
                path: entryPath,
                type: entry.isDirectory() ? 'directory' : 'file'
            });

            // Recursively list subdirectories if requested
            if (recursive && entry.isDirectory()) {
                try {
                    const subResults = await listWorkspaceFiles(entryPath, true);
                    results.push(...subResults);
                } catch (error) {
                    console.warn(`[listWorkspaceFiles] Warning: Could not read subdirectory ${entryPath}: ${error instanceof Error ? error.message : String(error)}`);
                }
            }
        }
    } catch (error) {
        console.error(`[listWorkspaceFiles] Error listing files in ${dirPath}: ${error instanceof Error ? error.message : String(error)}`);
        throw error;
    }

    return results;
}

async function main() {
    console.log('Starting VS Code MCP Server in standalone mode...');
    
    // Parse command line arguments
    const args = process.argv.slice(2);
    let port = 3000;
    let host = '127.0.0.1';
    
    // Simple argument parsing
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--port' && i + 1 < args.length) {
            port = parseInt(args[i + 1], 10);
            i++; // Skip the next argument
        } else if (args[i] === '--host' && i + 1 < args.length) {
            host = args[i + 1];
            i++; // Skip the next argument
        } else if (args[i] === '--help' || args[i] === '-h') {
            console.log(`
Usage: vscode-mcp-server [options]

Options:
  --port <number>    Port to listen on (default: 3000)
  --host <string>    Host to bind to (default: 127.0.0.1)
  --help, -h         Show this help message

Example:
  vscode-mcp-server --port 8080 --host 0.0.0.0
            `);
            process.exit(0);
        }
    }

    try {
        // Create mock terminal
        const mockTerminal = new MockTerminal() as any;
        
        // Default tool configuration - enable all tools
        const toolConfig: ToolConfiguration = {
            file: true,
            edit: true,
            shell: true,
            diagnostics: true,
            symbol: true
        };

        // Create and configure the MCP server
        const mcpServer = new MCPServer(port, host, mockTerminal, toolConfig);
        
        // Set up file listing callback
        mcpServer.setFileListingCallback(listWorkspaceFiles);
        
        // Setup tools
        mcpServer.setupTools();
        
        // Start the server
        await mcpServer.start();
        
        console.log(`✅ VS Code MCP Server is running at http://${host}:${port}/mcp`);
        console.log('Press Ctrl+C to stop the server');
        
        // Handle graceful shutdown
        process.on('SIGINT', async () => {
            console.log('\n🛑 Shutting down server...');
            try {
                await mcpServer.stop();
                console.log('✅ Server stopped successfully');
                process.exit(0);
            } catch (error) {
                console.error('❌ Error stopping server:', error);
                process.exit(1);
            }
        });

        process.on('SIGTERM', async () => {
            console.log('\n🛑 Received SIGTERM, shutting down server...');
            try {
                await mcpServer.stop();
                console.log('✅ Server stopped successfully');
                process.exit(0);
            } catch (error) {
                console.error('❌ Error stopping server:', error);
                process.exit(1);
            }
        });

    } catch (error) {
        console.error('❌ Failed to start MCP Server:', error instanceof Error ? error.message : String(error));
        process.exit(1);
    }
}

// Run the server
main().catch((error) => {
    console.error('❌ Unhandled error:', error);
    process.exit(1);
});